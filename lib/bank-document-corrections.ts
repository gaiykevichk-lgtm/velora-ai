import { randomUUID } from "node:crypto";
import { audit, bankInvoiceParty } from "./bank-transfer";

export const SELLER_CORRECTION_REASON = "French legal details: seller name, address, registration and VAT ID";

export async function reissueOrderDocuments(
	pool: any,
	orderId: string,
	actor: string,
	reason: string,
) {
	const client = await pool.connect();
	try {
		await client.query("BEGIN");
		const order = (await client.query("SELECT * FROM bank_orders WHERE id=$1 FOR UPDATE", [orderId])).rows[0];
		if (!order) throw Object.assign(new Error("Order not found."), { status: 404 });
		const revisions = (
			await client.query(
				"SELECT id,kind,from_document_id,document_id,reason,actor_email,created_at FROM bank_document_revisions WHERE order_id=$1 ORDER BY created_at DESC",
				[orderId],
			)
		).rows;
		if (revisions.some((row: any) => row.reason === reason)) {
			await client.query("ROLLBACK");
			return { documents: revisions, unchanged: true };
		}
		const current = (
			await client.query(
				"SELECT * FROM bank_order_documents WHERE order_id=$1 ORDER BY version DESC, created_at DESC",
				[orderId],
			)
		).rows;
		if (reason === SELLER_CORRECTION_REASON && ["confirmation", "invoice", "receipt"].some((kind) => !current.some((doc: any) => doc.kind === kind))) {
			throw Object.assign(new Error("All three original documents are required for the seller-details correction."), { status: 409 });
		}
		const party = bankInvoiceParty();
		for (const kind of ["confirmation", "invoice", "receipt"] as const) {
			const from = current.find((doc: any) => doc.kind === kind);
			if (!from) {
				if (kind === "receipt" && order.status !== "credited") continue;
				throw Object.assign(new Error(`The original ${kind} is missing from this order.`), { status: 409 });
			}
			const next = Math.max(0, ...current.filter((doc: any) => doc.kind === kind).map((doc: any) => Number(doc.version) || 1)) + 1;
			const id = randomUUID();
			const payload = {
				...(from.payload && typeof from.payload === "object" ? from.payload : {}),
				revision: { number: next, previousId: from.id, reason, actor, at: new Date().toISOString() },
				seller: party,
			};
			await client.query(
				"INSERT INTO bank_order_documents (id,order_id,kind,doc_number,version,payload) VALUES ($1,$2,$3,$4,$5,$6)",
				[id, orderId, kind, `${from.doc_number}-R${next}`, next, JSON.stringify(payload)],
			);
			await client.query(
				"INSERT INTO bank_document_revisions (id,order_id,kind,from_document_id,document_id,reason,actor_email) VALUES ($1,$2,$3,$4,$5,$6,$7)",
				[randomUUID(), orderId, kind, from.id, id, reason, actor],
			);
		}
		await audit(client, orderId, actor, "documents.reissued", { reason });
		await client.query("COMMIT");
	} catch (e) {
		await client.query("ROLLBACK").catch(() => undefined);
		throw e;
	} finally {
		client.release();
	}
}
