import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { type NextRequest, NextResponse } from "next/server";
import { user } from "@/lib/auth";
import { adminUser } from "@/lib/admin";
import { dbAsync } from "@/lib/db";
import { failure, unauthorized } from "@/lib/api";
import {
	bankConfig,
	bankAccountFromOrder,
	formatParisDate,
	formatParisDateTime,
	bankInvoiceParty,
	orderTransferCurrency,
	textPdf,
} from "@/lib/bank-transfer";
import { invoicePdf } from "@/lib/invoice-pdf.mjs";
import { bankInvoicePayment } from "@/lib/bank-invoice-state.mjs";

export const runtime = "nodejs";
export async function GET(req: NextRequest) {
	try {
		const cfg = bankConfig();
		const admin = await adminUser();
		const account = admin ? null : await user();
		if (!admin && !account) return NextResponse.redirect(new URL(`/studio?auth=login&returnTo=${encodeURIComponent(req.nextUrl.pathname+req.nextUrl.search)}`,req.url));
		const kind = req.nextUrl.searchParams.get("kind");
		const doc = req.nextUrl.searchParams.get("doc");
		const evidenceId = req.nextUrl.searchParams.get("evidenceId");
		const pool = await dbAsync();
		if (kind === "document" && doc) {
			const row = (
				await pool.query(
					"SELECT d.kind,d.doc_number,d.version,d.payload,o.id AS order_id,o.user_id,o.email,o.status,o.public_number,o.eur_amount,o.tokens,o.credited_tokens,o.buyer,o.seller,o.confirmed_at,o.terms_version FROM bank_order_documents d JOIN bank_orders o ON o.id=d.order_id WHERE d.id=$1",
					[doc],
				)
			).rows[0];
			if (!row)
				return NextResponse.json(
					{ error: "Document not found." },
					{ status: 404 },
				);
			if (!admin && row.user_id !== account.id)
				return NextResponse.json({ error: "Not found." }, { status: 404 });
			const b = row.buyer as Record<string, string>;
			const party = bankInvoiceParty();
			const receiver = bankAccountFromOrder(row.seller);
			const buyerName =
				row.buyer.kind === "company"
					? `${b.legalName}, reg. ${b.regNumber}`
					: b.fullName;
			const payments =
				row.status === "credited"
					? (
							await pool.query(
								"SELECT amount_cents,currency,bank_ref,payment_ref FROM bank_payments WHERE order_id=$1 ORDER BY received_date,created_at",
								[row.order_id],
							)
						).rows
					: [];
			const { receiptPaid: paid, paidCents, refs } = bankInvoicePayment(row, payments);
			const transferCurrency = orderTransferCurrency(row.seller);
			// Payment Confirmation: order date and credit date are separate facts.
			// The credit date comes from the stored credit event, never from the order.
			const creditedAt =
				row.kind === "receipt"
					? (
							await pool.query(
								"SELECT created_at FROM bank_audit_log WHERE order_id=$1 AND action='order.credited' ORDER BY created_at DESC LIMIT 1",
								[row.order_id],
							)
						).rows[0]?.created_at ?? null
					: null;
			const shownTokens = Number(row.credited_tokens ?? row.tokens);
			const shownAmount = paid ? paidCents / 100 : Number(row.eur_amount);
		const pdf = row.kind === "invoice" ? await invoicePdf({number:row.doc_number,date:new Date(row.confirmed_at).toISOString().slice(0,10),email:row.email,buyerName,method:receiver?.label ?? "Bank transfer",reference:refs.join(", "),amount:shownAmount,tokens:shownTokens,paid,totalPaid:paidCents/100,status:row.status === "credited" ? "Review" : row.status,currency:transferCurrency,seller:party}) : textPdf(`${row.kind} ${row.doc_number}`, [
				`${String(row.kind).toUpperCase()} ${row.doc_number} (v${row.version})`,
				...(row.kind === "receipt"
					? [
							`Order: ${row.public_number}`,
							`Order date: ${formatParisDate(row.confirmed_at)}`,
							`Tokens credited on: ${creditedAt ? formatParisDateTime(creditedAt) : "not credited yet"} (Paris time)`,
						]
					: [`Date: ${new Date(row.confirmed_at).toISOString().slice(0, 10)}   Order: ${row.public_number}`]),
				`Seller: ${party.legalName}, ${party.address}`,
				`Seller registration: ${party.registration} · VAT ${party.vatId}`,
				`Seller contact: ${party.email} · ${party.phone}`,
				`Buyer: ${buyerName}, ${b.country}`,
				`Buyer email: ${row.email}`,
				`Item: Prepaid BRENQ AI tokens (usage units for AI generation)`,
				`Quantity: ${shownTokens.toLocaleString("en-US")} tokens   Amount: ${shownAmount.toFixed(2)} EUR`,
				`Payment method: Bank transfer`,
				...(receiver ? [`Receiving account: ${receiver.label}. Payment currency: ${transferCurrency}.`] : []),
				...(transferCurrency !== "EUR"
					? [`Transfer amount: ${Number(row.eur_amount).toFixed(2)} ${transferCurrency} (order price ${shownAmount.toFixed(2)} EUR).`]
					: []),
				...(paid
					? [
							`Status: Paid`,
							`Payment received: ${(paidCents / 100).toFixed(2)} ${transferCurrency}`,
							`${Number(row.tokens).toLocaleString("en-US")} tokens credited to your balance.`,
							...(refs.length ? [`Payment reference: ${refs.join(", ")}`] : []),
						]
					: [
							`Status: ${row.status === "credited" ? "review" : row.status}`,
							`Transfer reference: Invoice ${row.doc_number}`,
						]),
				`Tokens valid 12 months from the credit date. Terms version ${row.terms_version}.`,
				...(row.version > 1 ? [`This copy replaces version ${row.version - 1}. The original payment and token credit remain unchanged.`] : []),
				`IBAN ${row.seller.iban}   BIC ${row.seller.bic}   Bank ${row.seller.bank}`,
			]);
			return new NextResponse(new Uint8Array(pdf), {
				headers: {
					"Content-Type": "application/pdf",
					"Content-Disposition": `attachment; filename="${row.kind}-${row.doc_number}.pdf"`,
				},
			});
		}
		const orderParam = req.nextUrl.searchParams.get("orderId");
		if (kind === "requisites" && orderParam) {
			const o = (
				await pool.query(
					"SELECT o.public_number,o.eur_amount,o.tokens,o.seller,o.buyer,o.user_id FROM bank_orders o WHERE o.id=$1",
					[orderParam],
				)
			).rows[0];
			if (!o)
				return NextResponse.json(
					{ error: "Order not found." },
					{ status: 404 },
				);
			if (!admin && o.user_id !== account.id)
				return NextResponse.json({ error: "Not found." }, { status: 404 });
			const sl = o.seller as Record<string, string>;
			const receiver = bankAccountFromOrder(o.seller);
			const invRow = (
				await pool.query(
					"SELECT doc_number FROM bank_order_documents WHERE order_id=$1 AND kind='invoice' ORDER BY version DESC, created_at DESC LIMIT 1",
					[orderParam],
				)
			).rows[0];
			const inv = invRow?.doc_number ?? o.public_number;
			const pdf = textPdf(`Payment details ${o.public_number}`, [
				`Payment details for order ${o.public_number}`,
				`Recipient: ${sl.legalName}`,
				`IBAN: ${sl.iban}`,
				`BIC: ${sl.bic}   Bank: ${sl.bank}`,
				`Bank address: ${sl.address}`,
				`Account: ${receiver?.label ?? "Bank transfer"}. Payment currency: ${orderTransferCurrency(o.seller)}.`,
				`Amount: ${Number(o.eur_amount).toFixed(2)} EUR (${Number(o.tokens).toLocaleString("en-US")} tokens)`,
				`Amount to transfer: ${Number(o.eur_amount).toFixed(2)} ${orderTransferCurrency(o.seller)}.`,
				`Payment reference: Invoice ${inv}`,
				`Use the payment reference shown above. Tokens are credited after the receipt is confirmed.`,
			]);
			return new NextResponse(new Uint8Array(pdf), {
				headers: {
					"Content-Type": "application/pdf",
					"Content-Disposition": `attachment; filename="payment-details-${o.public_number}.pdf"`,
				},
			});
		}
		if (kind === "refund" && doc) {
			if (!admin)
				return NextResponse.json(
					{ error: "Administrator access required." },
					{ status: 403 },
				);
			const r = (
				await pool.query(
					"SELECT r.*,o.public_number FROM bank_refunds r JOIN bank_orders o ON o.id=r.order_id WHERE r.id=$1",
					[doc],
				)
			).rows[0];
			if (!r)
				return NextResponse.json(
					{ error: "Refund not found." },
					{ status: 404 },
				);
			const pdf = textPdf(`Refund ${r.id.slice(0, 8)}`, [
				`Refund record for order ${r.public_number}, status ${r.status}.`,
				`Amount: ${Number(r.amount_cents) / 100} EUR, bank ref ${r.bank_ref || "manual"}.`,
				`Reason: ${r.reason}. Decided by ${r.decided_by} at ${r.decided_at}.`,
			]);
			return new NextResponse(new Uint8Array(pdf), {
				headers: {
					"Content-Type": "application/pdf",
					"Content-Disposition": `attachment; filename="refund-${r.public_number}.pdf"`,
				},
			});
		}
		if (evidenceId) {
			const row = (
				await pool.query(
					"SELECT e.*,o.user_id FROM bank_evidence e JOIN bank_orders o ON o.id=e.order_id WHERE e.id=$1",
					[evidenceId],
				)
			).rows[0];
			if (!row)
				return NextResponse.json({ error: "File not found." }, { status: 404 });
			if (!admin && row.user_id !== account.id)
				return NextResponse.json({ error: "Not found." }, { status: 404 });
			if (row.uploaded_by === "system")
				return new NextResponse(
					new Uint8Array(
						Buffer.from(
							`Generated confirmation for order file ${row.file_name}. Regenerate from Documents.`,
						),
					),
					{ headers: { "Content-Type": "text/plain" } },
				);
			const buf = await readFile(
				join(cfg.evidenceDir, row.order_id, row.file_name).includes("..")
					? "/dev/null"
					: join(cfg.evidenceDir, row.order_id, row.file_name),
			);
			return new NextResponse(new Uint8Array(buf), {
				headers: {
					"Content-Type": row.mime,
					"Content-Disposition": `attachment; filename="${row.file_name}"`,
				},
			});
		}
		if (req.nextUrl.searchParams.get("dossier") === "zip") {
			return NextResponse.json(
				{
					error:
						"Use the dossier PDF endpoint; original bank files download per evidence item.",
				},
				{ status: 400 },
			);
		}
		return NextResponse.json({ error: "Unknown download." }, { status: 400 });
	} catch (e) {
		return failure(e);
	}
}
