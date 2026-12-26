import { createHash, randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { type NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { adminUser } from "@/lib/admin";
import { dbAsync } from "@/lib/db";
import { failure } from "@/lib/api";
import {
	audit,
	bankAccountFromOrder,
	bankConfig,
	nextBankStatus,
	buildOrderDossier,
} from "@/lib/bank-transfer";
import { deliverPurchaseReceipt } from "@/lib/receipt-delivery";
import { refreshEmailStatuses } from "@/lib/email-log";
import { grantTokens } from "@/lib/tokens";
import { reissueOrderDocuments } from "@/lib/bank-document-corrections";

export const runtime = "nodejs";
const paymentBase = {
	orderId: z.string().uuid(),
	senderName: z.string().min(2).max(200),
	amount: z.number().positive().max(100000),
	currency: z.string().regex(/^[A-Z]{3}$/),
	receivedDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
	bankRef: z.string().max(200).optional().nullable(),
	paymentRef: z.string().max(200),
	matchBasis: z.string().min(5).max(2000),
	idempotencyKey: z.string().uuid().optional(),
};
const paymentSchema = z.object(paymentBase);
const swiftPaymentSchema = z.object(paymentBase).extend({
	orderCurrencyAmount: z.number().positive().max(100000000).optional(),
});
const markSchema = z.object({
	orderId: z.string().uuid(),
	note: z.string().max(2000).default(""),
});
const refundSchema = z.object({
	orderId: z.string().uuid(),
	amount: z.number().positive().max(100000),
	status: z.enum(["requested", "decided", "executed"]),
	reason: z.string().min(2).max(2000),
	bankRef: z.string().max(200).default(""),
	tokenCorrection: z.number().int().min(0).max(1000000).default(0),
});

const documentRevisionSchema = z.object({
	orderId: z.string().uuid(),
	reason: z.string().trim().min(5).max(500),
});
function eurToCents(n: number) {
	return Math.round(n * 100);
}

export async function GET(req: NextRequest) {
	try {
		const cfg = bankConfig();
		const admin = await adminUser();
		if (!admin)
			return NextResponse.json(
				{ error: "Administrator access required." },
				{ status: 403 },
			);
		const orderId = req.nextUrl.searchParams.get("orderId");
		if (!orderId || !z.string().uuid().safeParse(orderId).success)
			return NextResponse.json({ error: "Invalid order." }, { status: 400 });
		const pool = await dbAsync();
		if (!("connect" in pool))
			throw new Error("Bank transfer admin requires persistent PostgreSQL.");
		const dossier = await buildOrderDossier(pool, orderId, cfg.evidenceDir);
		if (!dossier)
			return NextResponse.json({ error: "Order not found." }, { status: 404 });
		await audit(pool, orderId, admin.email, "dossier.downloaded", {
			files: dossier.fileCount,
			via: "GET",
		});
		return new NextResponse(new Uint8Array(dossier.zip), {
			headers: {
				"Content-Type": "application/zip",
				"Content-Disposition": `attachment; filename="dossier-${dossier.publicNumber}.zip"`,
			},
		});
	} catch (e) {
		return failure(e);
	}
}

export async function POST(req: NextRequest) {
	try {
		const cfg = bankConfig();
		const admin = await adminUser();
		if (!admin)
			return NextResponse.json(
				{ error: "Administrator access required." },
				{ status: 403 },
			);
		const action = req.nextUrl.searchParams.get("action");
		const pool = await dbAsync();
		if (!("connect" in pool))
			throw new Error("Bank transfer admin requires persistent PostgreSQL.");
		const body = await req.json().catch(() => null);
		if (action === "reissue-documents") {
			const parsed = documentRevisionSchema.safeParse(body);
			if (!parsed.success) return NextResponse.json({ error: "Provide the order and a reason for reissuing the documents." }, { status: 400 });
			const result = await reissueOrderDocuments(pool, parsed.data.orderId, admin.email, parsed.data.reason);
			const versions = (await pool.query(
				"SELECT id,kind,doc_number,version,created_at FROM bank_order_documents WHERE order_id=$1 ORDER BY kind,version DESC",
				[parsed.data.orderId],
			)).rows;
			return NextResponse.json({ ...result, unchanged: result?.unchanged ?? false, documents: versions });
		}
		if (action === "resend-receipt") {
			// Sends the payment-confirmation email again. Never credits tokens or
			// creates a new invoice; the send is recorded in the order's email log.
			const parsed = markSchema.safeParse(body);
			if (!parsed.success)
				return NextResponse.json({ error: "Invalid request." }, { status: 400 });
			const current = (
				await pool.query("SELECT status FROM bank_orders WHERE id=$1", [
					parsed.data.orderId,
				])
			).rows[0];
			if (!current)
				return NextResponse.json({ error: "Order not found." }, { status: 404 });
			if (current.status !== "credited")
				return NextResponse.json(
					{ error: "Confirmation can be resent only after tokens are credited." },
					{ status: 409 },
				);
			await deliverPurchaseReceipt("bank", parsed.data.orderId, {
				resend: true,
				actor: admin.email,
			});
			return NextResponse.json({ sent: true });
		}
		if (action === "email-status") {
			const parsed = markSchema.safeParse(await req.json().catch(() => null));
			if (!parsed.success)
				return NextResponse.json({ error: "Invalid request." }, { status: 400 });
			const result = await refreshEmailStatuses(pool, parsed.data.orderId);
			return NextResponse.json(result);
		}
		if (action === "grant") {
			// Support tool: credit tokens to an existing account without an order.
			const parsed = z
				.object({
					email: z.string().email(),
					tokens: z.number().int().min(1).max(1_000_000),
					verify: z.boolean().default(false),
					note: z.string().max(2000).default(""),
				})
				.safeParse(await req.json().catch(() => null));
			if (!parsed.success)
				return NextResponse.json(
					{ error: "Provide a valid email and a positive token amount." },
					{ status: 400 },
				);
			const { email, tokens, verify, note } = parsed.data;
			const target = (
				await pool.query(
					"SELECT id,email,tokens,email_verified FROM users WHERE lower(email)=lower($1)",
					[email],
				)
			).rows[0];
			if (!target)
				return NextResponse.json(
					{ error: "No account with that email." },
					{ status: 404 },
				);
			const client = await (pool as any).connect();
			try {
				await client.query("BEGIN");
				if (verify)
					await client.query(
						"UPDATE users SET email_verified=true WHERE id=$1",
						[target.id],
					);
				const reason = `Manual grant by ${admin.email}`;
				await grantTokens(client, target.id, tokens, reason);
				await client.query(
					"INSERT INTO token_transactions (id,user_id,amount,reason) VALUES ($1,$2,$3,$4)",
					[randomUUID(), target.id, tokens, reason],
				);
				await audit(client, null, admin.email, "account.granted", {
					email: target.email,
					tokens,
					verified: verify,
					note,
				});
				await client.query("COMMIT");
				const fresh = (
					await pool.query("SELECT tokens FROM users WHERE id=$1", [target.id])
				).rows[0];
				return NextResponse.json({
					granted: tokens,
					email: target.email,
					verified: verify || Boolean(target.email_verified),
					tokens: Number(fresh?.tokens ?? 0),
				});
			} catch (e) {
				await client.query("ROLLBACK");
				throw e;
			} finally {
				client.release();
			}
		}
		if (action === "payment") {
			const parsed = swiftPaymentSchema.safeParse(
				await req.json().catch(() => null),
			);
			if (!parsed.success)
				return NextResponse.json(
					{ error: "Complete all payment fields, including the match basis." },
					{ status: 400 },
				);
			const p = parsed.data;
			const key = p.idempotencyKey ?? randomUUID();
			const seen = await pool.query(
				"SELECT order_id FROM bank_order_events WHERE id=$1",
				[key],
			);
			if (seen.rows[0]) {
				const existing = await pool.query(
					"SELECT * FROM bank_payments WHERE order_id=$1 ORDER BY created_at DESC LIMIT 5",
					[seen.rows[0].order_id],
				);
				return NextResponse.json({
					payment: existing.rows[0] ?? null,
					duplicate: true,
				});
			}
			const foundOrder = await pool.query("SELECT * FROM bank_orders WHERE id=$1", [p.orderId]);
			const order = foundOrder.rows[0];
			if (!order)
				return NextResponse.json(
					{ error: "Order not found." },
					{ status: 404 },
				);
			if (["cancelled", "refunded"].includes(order.status))
				return NextResponse.json(
					{ error: `Order is ${order.status}.` },
					{ status: 409 },
				);
			const received = new Date(`${p.receivedDate}T12:00:00Z`);
			if (
				Number.isNaN(received.getTime()) ||
				received > new Date(Date.now() + 86400000)
			)
				return NextResponse.json(
					{ error: "Received date is invalid." },
					{ status: 400 },
				);
			const receiver = bankAccountFromOrder(order.seller);
			const transferCurrency = receiver?.currency ?? "EUR";
			if (
				(transferCurrency === "EUR" && p.currency !== "EUR") ||
				(transferCurrency === "GBP" && p.currency !== "GBP") ||
				!receiver
			)
				return NextResponse.json(
					{ error: `Record the incoming payment in ${transferCurrency}, as shown on this order.` },
					{ status: 400 },
				);
			const orderCurrencyAmount = p.orderCurrencyAmount ?? p.amount;
			const cents = eurToCents(p.amount);
			const client = await (pool as any).connect();
			let payment: any;
			try {
				await client.query("BEGIN");
				const locked = await client.query(
					"SELECT * FROM bank_orders WHERE id=$1 FOR UPDATE",
					[p.orderId],
				);
				const current = locked.rows[0];
				if (["cancelled", "refunded"].includes(current.status))
					throw Object.assign(new Error(`Order is ${current.status}.`), {
						status: 409,
					});
				if (current.status === "credited")
					throw Object.assign(new Error("Order is already credited."), {
						status: 409,
					});
				if (current.status === "review")
					throw Object.assign(
						new Error("This order is on review. Clear review before recording the receipt."),
						{ status: 409 },
					);
				await client
					.query(
						"INSERT INTO bank_payments (id,order_id,sender_name,amount_cents,currency,received_date,bank_ref,payment_ref,match_basis,decided_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)",
						[
							randomUUID(),
							p.orderId,
							p.senderName.trim(),
							cents,
							p.currency,
							p.receivedDate,
							p.bankRef?.trim() || null,
							p.paymentRef.trim(),
							p.matchBasis.trim(),
							admin.email,
						],
					)
					.catch((e: any) => {
						if (e?.code === "23505")
							throw Object.assign(
								new Error(
									"This bank operation was already recorded for this order.",
								),
								{ status: 409 },
							);
						throw e;
					});
				await client.query(
					"INSERT INTO bank_order_events (id,order_id,kind,payload) VALUES ($1,$2,'payment.recorded',$3)",
					[
						key,
						p.orderId,
						JSON.stringify({
							cents,
								currency: p.currency,
								orderCurrencyAmount,
							ref: p.bankRef ?? null,
							basis: p.matchBasis.slice(0, 200),
						}),
					],
				);
				const all = await client.query(
					"SELECT amount_cents,currency FROM bank_payments WHERE order_id=$1",
					[p.orderId],
				);
				const paidCents = all.rows.reduce(
					(n: number, r: any) =>
						n + Number(r.amount_cents) * (r.currency === p.currency ? 1 : 0),
					0,
				);
				const missingCurrency = all.rows.some(
					(r: any) => r.currency !== p.currency,
				);
				const full = paidCents >= Number(current.eur_amount) * 100;
				if (p.currency === "GBP" && orderCurrencyAmount !== Number(current.eur_amount))
					await audit(client, p.orderId, admin.email, "swift.amount_difference", {
						orderEur: Number(current.eur_amount),
						reviewedEurEquivalent: orderCurrencyAmount,
						receivedGbp: p.amount,
					});
				// Manual confirmation only; a payment record never credits by itself.
				const next =
					missingCurrency || !full
						? "review"
						: nextBankStatus(
								current.status,
								100,
								100,
							);
				await client.query(
					"UPDATE bank_orders SET status=$2,updated_at=now() WHERE id=$1",
					[p.orderId, next],
				);
				await audit(client, p.orderId, admin.email, "payment.recorded", {
					cents,
					orderCurrencyAmount,
					full,
					currency: p.currency,
				});
				await client.query("COMMIT");
				payment = (
					await pool.query(
						"SELECT * FROM bank_payments WHERE order_id=$1 ORDER BY created_at DESC LIMIT 1",
						[p.orderId],
					)
				).rows[0];
			} catch (e) {
				await client.query("ROLLBACK");
				throw e;
			} finally {
				client.release();
			}
			return NextResponse.json({ payment }, { status: 201 });
		}
		if (action === "credit") {
			const parsed = markSchema.safeParse(await req.json().catch(() => null));
			if (!parsed.success)
				return NextResponse.json(
					{ error: "Invalid request." },
					{ status: 400 },
				);
			const client = await (pool as any).connect();
			try {
				await client.query("BEGIN");
				const locked = await client.query(
					"SELECT * FROM bank_orders WHERE id=$1 FOR UPDATE",
					[parsed.data.orderId],
				);
				const order = locked.rows[0];
				if (!order)
					throw Object.assign(new Error("Order not found."), { status: 404 });
				if (order.status === "credited")
					throw Object.assign(new Error("Order is already credited."), {
						status: 409,
					});
				const paid = await client.query(
					"SELECT MIN(currency)::text AS currency,COALESCE(SUM(amount_cents),0)::int AS paid,COUNT(*)::int AS count FROM bank_payments WHERE order_id=$1",
					[parsed.data.orderId],
				);
				const paidCents = Number(paid.rows[0].paid);
				const transferCurrency = bankAccountFromOrder(order.seller)?.currency ?? "EUR";
				if (paid.rows[0].count > 0 && (paid.rows[0].currency !== transferCurrency || Number(paid.rows[0].count) !== 1))
					throw Object.assign(
						new Error(`This order needs one recorded ${transferCurrency} receipt before crediting. Review existing receipts first.`),
						{ status: 409 },
					);
				if (paidCents <= 0)
					throw Object.assign(
						new Error(`A recorded ${transferCurrency} receipt is required before crediting.`),
						{ status: 409 },
					);
				// Credit by the actually received amount: a partial or overpaid
				// transfer adjusts the purchase instead of waiting for the rest.
				// Rate: 100 tokens per EUR (1 token per cent).
				const tokens = Math.floor(paidCents / 100) * 100;
				if (tokens < 100)
					throw Object.assign(
						new Error("The received amount is below the minimum credit."),
						{ status: 409 },
					);
				// A payer who differs from the buyer stays on manual review:
				// the purchase data is never rewritten with the sender's name.
				const payer = await client.query(
					"SELECT sender_name FROM bank_payments WHERE order_id=$1 ORDER BY created_at DESC LIMIT 1",
					[parsed.data.orderId],
				);
				const norm = (v: string) =>
					v
						.toLowerCase()
						.normalize("NFD")
						.replace(/[̀-ͯ]/g, "")
						.replace(/[^a-z0-9]+/g, " ")
						.trim();
				const buyerName =
					order.buyer?.fullName || order.buyer?.legalName || "";
				const payerName = payer.rows[0]?.sender_name || "";
				const nPayer = norm(payerName);
				const nBuyer = norm(buyerName);
				const payerMatches =
					nPayer === nBuyer ||
					(nPayer.length > 3 &&
						nBuyer.length > 3 &&
						(nPayer.includes(nBuyer) || nBuyer.includes(nPayer)));
				if (!payerMatches) {
					await client.query(
						"UPDATE bank_orders SET status='review',updated_at=now() WHERE id=$1",
						[parsed.data.orderId],
					);
					await audit(
						client,
						parsed.data.orderId,
						admin.email,
						"order.review",
						{
							reason: "Payer name differs from the buyer",
							payer: payerName,
							buyer: buyerName,
							note: parsed.data.note,
						},
					);
					await client.query("COMMIT");
					return NextResponse.json({
						review: true,
						message:
							"Payer name differs from the buyer. The order is left on manual review; buyer data was not changed.",
					});
				}
				const account = await client.query("SELECT id FROM users WHERE id=$1", [
					order.user_id,
				]);
				if (!account.rowCount) throw new Error("Buyer account is missing.");
				await grantTokens(
					client,
					order.user_id,
					tokens,
					`Bank transfer ${order.public_number}`,
				);
				await client.query(
					"INSERT INTO token_transactions (id,user_id,amount,reason) VALUES ($1,$2,$3,$4)",
					[
						randomUUID(),
						order.user_id,
						tokens,
						`Bank transfer ${order.public_number}`,
					],
				);
				await client.query(
					"UPDATE bank_orders SET status='credited',credited_tokens=$2,updated_at=now() WHERE id=$1",
					[parsed.data.orderId, tokens],
				);
				await client.query(
					"INSERT INTO purchase_receipt_outbox (method,order_id) VALUES ('bank',$1) ON CONFLICT (method,order_id) DO NOTHING",
					[parsed.data.orderId],
				);
				const year = new Date().getUTCFullYear();
				const receiptNo = `PAY-${year}-${order.public_number.slice(-6)}`;
				await client.query(
					"INSERT INTO bank_order_documents (id,order_id,kind,doc_number,payload) VALUES ($1,$2,'receipt',$3,$4) ON CONFLICT (doc_number) DO NOTHING",
					[
						randomUUID(),
						parsed.data.orderId,
						receiptNo,
						JSON.stringify({ paidCents, paidCurrency: transferCurrency, by: admin.email }),
					],
				);
				await audit(
					client,
					parsed.data.orderId,
					admin.email,
					"order.credited",
					{
						tokens,
						received: paidCents / 100,
						paidCurrency: transferCurrency,
						orderedEur: Number(order.eur_amount),
						adjusted: transferCurrency === "EUR" && paidCents !== Number(order.eur_amount) * 100,
						note: parsed.data.note,
					},
				);
				await client.query("COMMIT");
				try {
					await deliverPurchaseReceipt("bank", parsed.data.orderId);
				} catch (e) {
					console.error("[receipt] bank delivery failed", (e as Error).message);
				}
				return NextResponse.json({ credited: true });
			} catch (e) {
				await client.query("ROLLBACK");
				const status = (e as { status?: number }).status;
				if (status)
					return NextResponse.json({ error: (e as Error).message }, { status });
				throw e;
			} finally {
				client.release();
			}
		}
		if (action === "mark") {
			const parsed = z
				.object({
					orderId: z.string().uuid(),
					status: z.enum(["review", "reported", "cancelled"]),
					note: z.string().max(2000).default(""),
				})
				.safeParse(await req.json().catch(() => null));
			if (!parsed.success)
				return NextResponse.json({ error: "Invalid status." }, { status: 400 });
			const current = (
				await pool.query("SELECT status FROM bank_orders WHERE id=$1", [
					parsed.data.orderId,
				])
			).rows[0];
			if (!current)
				return NextResponse.json(
					{ error: "Order not found." },
					{ status: 404 },
				);
			if (["credited", "refunded"].includes(current.status))
				return NextResponse.json(
					{ error: `Order is ${current.status}.` },
					{ status: 409 },
				);
			await pool.query(
				"UPDATE bank_orders SET status=$2,updated_at=now() WHERE id=$1",
				[parsed.data.orderId, parsed.data.status],
			);
			await audit(
				pool,
				parsed.data.orderId,
				admin.email,
				`order.${parsed.data.status}`,
				{ note: parsed.data.note },
			);
			return NextResponse.json({ status: parsed.data.status });
		}
		if (action === "refund") {
			const parsed = refundSchema.safeParse(await req.json().catch(() => null));
			if (!parsed.success)
				return NextResponse.json(
					{ error: "Complete refund amount, reason and status." },
					{ status: 400 },
				);
			const client = await (pool as any).connect();
			try {
				await client.query("BEGIN");
				const locked = await client.query(
					"SELECT * FROM bank_orders WHERE id=$1 FOR UPDATE",
					[parsed.data.orderId],
				);
				if (!locked.rows[0])
					throw Object.assign(new Error("Order not found."), { status: 404 });
				await client.query(
					"INSERT INTO bank_refunds (id,order_id,amount_cents,status,reason,bank_ref,decided_by) VALUES ($1,$2,$3,$4,$5,$6,$7)",
					[
						randomUUID(),
						parsed.data.orderId,
						eurToCents(parsed.data.amount),
						parsed.data.status,
						parsed.data.reason,
						parsed.data.bankRef,
						admin.email,
					],
				);
				if (parsed.data.status === "executed") {
					if (parsed.data.tokenCorrection > 0)
						await client.query(
							"INSERT INTO token_transactions (id,user_id,amount,reason) VALUES ($1,$2,$3,$4)",
							[
								randomUUID(),
								locked.rows[0].user_id,
								-parsed.data.tokenCorrection,
								`Refund correction for ${locked.rows[0].public_number}`,
							],
						);
					await client.query(
						"UPDATE bank_orders SET status='refunded',updated_at=now() WHERE id=$1",
						[parsed.data.orderId],
					);
				}
				await audit(
					client,
					parsed.data.orderId,
					admin.email,
					`refund.${parsed.data.status}`,
					{ amount: parsed.data.amount },
				);
				await client.query("COMMIT");
				return NextResponse.json({ recorded: true });
			} catch (e) {
				await client.query("ROLLBACK");
				throw e;
			} finally {
				client.release();
			}
		}
		if (action === "contract") {
			const body = (await req.json().catch(() => null)) as {
				orderId?: string;
				fileName?: string;
				mime?: string;
				dataBase64?: string;
			} | null;
			if (!body?.orderId || !body.fileName || !body.mime || !body.dataBase64)
				return NextResponse.json(
					{ error: "Attach the signed contract file." },
					{ status: 400 },
				);
			const buf = Buffer.from(body.dataBase64, "base64");
			if (buf.length === 0 || buf.length > 15 * 1024 * 1024)
				return NextResponse.json(
					{ error: "File must be 1 byte to 15 MB." },
					{ status: 400 },
				);
			const dir = join(cfg.evidenceDir, body.orderId);
			await mkdir(dir, { recursive: true });
			const safe = body.fileName.replace(/[^A-Za-z0-9._-]/g, "_").slice(0, 120);
			const stored = `contract-${safe}`;
			await writeFile(join(dir, stored), buf);
			await pool.query(
				"INSERT INTO bank_evidence (id,order_id,file_name,mime,size_bytes,sha256,uploaded_by) VALUES ($1,$2,$3,$4,$5,$6,$7)",
				[
					randomUUID(),
					body.orderId,
					stored,
					body.mime.slice(0, 120),
					buf.length,
					createHash("sha256").update(buf).digest("hex"),
					admin.email,
				],
			);
			await audit(pool, body.orderId, admin.email, "contract.attached", {
				file: safe,
			});
			return NextResponse.json({ attached: true });
		}
		if (action === "dossier") {
			const orderId =
				req.nextUrl.searchParams.get("orderId") ??
				((await req.json().catch(() => null)) as { orderId?: string } | null)
					?.orderId;
			if (!orderId || !z.string().uuid().safeParse(orderId).success)
				return NextResponse.json({ error: "Invalid order." }, { status: 400 });
			const dossier = await buildOrderDossier(pool, orderId, cfg.evidenceDir);
			if (!dossier)
				return NextResponse.json(
					{ error: "Order not found." },
					{ status: 404 },
				);
			await audit(pool, orderId, admin.email, "dossier.downloaded", {
				files: dossier.fileCount,
			});
			return new NextResponse(new Uint8Array(dossier.zip), {
				headers: {
					"Content-Type": "application/zip",
					"Content-Disposition": `attachment; filename="dossier-${dossier.publicNumber}.zip"`,
				},
			});
		}
		return NextResponse.json(
			{ error: "Unknown admin action." },
			{ status: 400 },
		);
	} catch (e) {
		return failure(e);
	}
}
