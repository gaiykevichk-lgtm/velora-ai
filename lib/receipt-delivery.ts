import { randomUUID } from "node:crypto";
import { cardInvoice } from "./invoice-order";
import { dbAsync } from "./db";
import { parisIsoDate } from "./bank-transfer";
import { recordBankEmail } from "./email-log";
import { purchaseReceipt } from "./purchase-receipt.mjs";
import { sendHtmlMail } from "./verify-email";

type Method = "card" | "bank";
type DeliveryOptions = { resend?: boolean; actor?: string };

// Claim one queued receipt atomically. Expired claims require human review rather
// than automatic re-sending: the provider could have accepted a timed-out request.
// A manual resend builds a fresh message and never touches the outbox or balances.
export async function deliverPurchaseReceipt(
	method: Method,
	orderId: string,
	options: DeliveryOptions = {},
) {
	const pool = await dbAsync();
	if (!options.resend) {
		const claimed = await pool.query(
			"UPDATE purchase_receipt_outbox SET state='sending',attempts=attempts+1,updated_at=now() WHERE method=$1 AND order_id=$2 AND state='pending' RETURNING attempts",
			[method, orderId],
		);
		if (!claimed.rowCount) return { sent: false, reason: "not-pending" };
	}
	try {
		const result =
			method === "card"
				? await pool.query(
						"SELECT id,email,eur_amount,tokens,status,paid_at AS credit_date FROM payment_orders WHERE id=$1",
						[orderId],
					)
				: await pool.query(
						"SELECT o.id,o.email,o.eur_amount,COALESCE(o.credited_tokens,o.tokens) AS tokens,o.status,d.id AS invoice_id,d.doc_number AS invoice_number,o.buyer FROM bank_orders o JOIN bank_order_documents d ON d.order_id=o.id AND d.kind='invoice' WHERE o.id=$1 ORDER BY d.version DESC,d.created_at DESC LIMIT 1",
						[orderId],
					);
		const order =
			method === "card" ? await cardInvoice(orderId) : result.rows[0];
		if (method === "card" && order) order.credit_date = order.paid_at;
		if (method === "bank" && order) {
			// The receipt date is the moment tokens were credited, not the order date
			// and not the time the document is downloaded.
			const credited = await pool.query(
				"SELECT created_at FROM bank_audit_log WHERE order_id=$1 AND action='order.credited' ORDER BY created_at DESC LIMIT 1",
				[orderId],
			);
			order.credit_date = credited.rows[0]?.created_at ?? null;
		}
		if (!order || order.status !== "credited" || !order.credit_date)
			throw new Error("Credited order or invoice is missing.");
		const date = new Date(order.credit_date);
		const origin = new URL(process.env.APP_BASE_URL || "");
		if (
			origin.protocol !== "https:" ||
			origin.username ||
			origin.password ||
			origin.pathname !== "/" ||
			origin.search ||
			origin.hash
		)
			throw new Error("APP_BASE_URL must be an HTTPS origin.");
		const invoiceNumber = order.invoice_number;
		const invoicePath =
			method === "card"
				? `/api/payments/invoice?orderId=${encodeURIComponent(order.id)}`
				: `/api/bank-transfer/documents?kind=document&doc=${encodeURIComponent(order.invoice_id)}`;
		// Match the invoice ledger, including a confirmed overpayment.
		const paid =
			method === "bank"
				? (
						await pool.query(
							"SELECT COALESCE(SUM(amount_cents),0)::int AS paid FROM bank_payments WHERE order_id=$1",
							[orderId],
						)
					).rows[0]
				: null;
		const content = purchaseReceipt({
			status: order.status,
			email: order.email,
			buyerName:
				order.buyer_name || order.buyer?.legalName || order.buyer?.fullName,
			invoiceNumber,
			invoiceUrl: new URL(invoicePath, origin).href,
			date:
				method === "bank"
					? parisIsoDate(date)
					: date.toISOString().slice(0, 10),
			method: method === "card" ? "Card" : "Bank transfer",
			tokens: Number(order.tokens),
			amount:
				method === "bank" ? Number(paid.paid) / 100 : Number(order.eur_amount),
			orderedEur: method === "bank" ? Number(order.eur_amount) : undefined,
		});
		let message: { to: string; subject: string; text: string; html: string };
		if (options.resend) {
			message = { to: order.email, ...content };
		} else {
			const stored = await pool.query(
				"UPDATE purchase_receipt_outbox SET payload=COALESCE(payload,$3::jsonb),first_attempt_at=COALESCE(first_attempt_at,now()) WHERE method=$1 AND order_id=$2 RETURNING payload",
				[method, orderId, JSON.stringify({ to: order.email, ...content })],
			);
			message = stored.rows[0].payload;
		}
		const sent = await sendHtmlMail(
			message.to,
			message.subject,
			message.text,
			message.html,
			options.resend
				? `receipt-resend/${orderId}/${randomUUID()}`
				: `receipt/${method}/${orderId}`,
		);
		if (!sent.sent) throw new Error("Mail transport is not configured.");
		if (method === "bank")
			await recordBankEmail(pool, {
				orderId,
				kind: "receipt",
				to: message.to,
				subject: message.subject,
				body: message.text,
				html: message.html,
				providerId: sent.messageId,
				state: "sent",
			});
		if (options.resend) {
			await pool.query(
				"INSERT INTO bank_audit_log (id,order_id,actor_email,action,detail) VALUES ($1,$2,$3,'receipt.resent',$4)",
				[
					randomUUID(),
					orderId,
					options.actor ?? "system",
					JSON.stringify({ messageId: sent.messageId }),
				],
			);
			return { sent: true };
		}
		await pool.query(
			"UPDATE purchase_receipt_outbox SET state='sent',message_id=$3,sent_at=now(),updated_at=now(),last_error=NULL WHERE method=$1 AND order_id=$2",
			[method, orderId, sent.messageId],
		);
		return { sent: true };
	} catch (error) {
		// An ambiguous provider response must be reviewed before retry; otherwise the
		// first request could have been delivered even when the connection timed out.
		if (!options.resend)
			await pool.query(
				"UPDATE purchase_receipt_outbox SET state='failed',last_error=$3,updated_at=now() WHERE method=$1 AND order_id=$2",
				[method, orderId, String((error as Error).message).slice(0, 300)],
			);
		throw error;
	}
}
