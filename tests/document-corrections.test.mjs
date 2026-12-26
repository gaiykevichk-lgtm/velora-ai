import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PDFDocument, PDFName } from "pdf-lib";
import { invoicePdf } from "../lib/invoice-pdf.mjs";
import { COMPANY } from "../lib/company.ts";
import { newDb } from "pg-mem";
import { registerHooks } from "node:module";
import { fileURLToPath } from "node:url";

registerHooks({
	resolve(specifier, context, nextResolve) {
		if ((specifier.startsWith("./") || specifier.startsWith("../")) && !specifier.endsWith(".ts") && !specifier.endsWith(".mjs")) {
			const parent = fileURLToPath(context.parentURL);
			if (!parent.includes("/lib/")) return nextResolve(specifier, context);
			const suffix = specifier === "./company" || specifier === "./bank-transfer" ? ".ts" : "-correction-test-only.mjs";
			return nextResolve(`${specifier}${suffix}`, context);
		}
		return nextResolve(specifier, context);
	},
});
const { reissueOrderDocuments, SELLER_CORRECTION_REASON } = await import("../lib/bank-document-corrections.ts");
const { textPdf } = await import("../lib/bank-transfer.ts");

const read = (path) => readFileSync(path, "utf8");
const sample = {
	number: "INV-2026-000001", date: "2026-12-25", email: "buyer@example.com", buyerName: "BRENQ Test",
	method: "SEPA / SEPA Instant — FINOM", reference: "PAY-2026-000001", amount: 10, tokens: 1000,
	paid: true, totalPaid: 10, status: "credited", currency: "EUR",
};

test("approved invoice has BRENQ details, a complete order number and no visible legacy brand", async () => {
	const bytes = await invoicePdf(sample);
	const text = bytes.toString("latin1");
	assert.doesNotMatch(text, /Velora|OMNIX21|veloraai\.pro/);
	const doc = await PDFDocument.load(bytes);
	assert.equal(doc.getTitle(), `BRENQ AI Invoice ${sample.number}`);
	assert.equal(doc.getAuthor(), COMPANY.name);
	assert.equal(doc.getPageCount(), 1);
	assert.equal(doc.getPages()[0].getWidth(), 594.95999);
	const artwork = doc.getPages()[0].node.normalizedEntries().Contents.array
		.map((ref) => doc.context.lookup(ref))
		.find((stream) => stream.contents?.length > 10000);
	const source = Buffer.from(artwork.contents).toString("latin1");
	assert.doesNotMatch(source, /592\.65628 77 Tm/);
	assert.doesNotMatch(source, /\bTj\b|\bTJ\b/);
	assert.match(source, /\bBDC\b/);
	assert.doesNotMatch(source, /\bBT\b[\s\S]*?\bET\b/);
	assert.equal(doc.getPageCount(), 1);
	const fonts = doc.getPages()[0].node.normalizedEntries().Resources.lookup(PDFName.of("Font"));
	assert.ok([...fonts.entries()].some(([, ref]) => doc.context.lookup(ref).get(PDFName.of("Subtype"))?.toString() === "/Type0"));
});

test("all bank documents use BRENQ particulars and new orders use the BRQ prefix", () => {
	const orders = read("app/api/bank-transfer/orders/route.ts");
	const documents = read("app/api/bank-transfer/documents/route.ts");
	const party = read("lib/bank-transfer.ts");
	assert.match(read("lib/company.ts"), /vatId: "FR35133906503"/);
	assert.equal(COMPANY.vatId, "FR35133906503");
	assert.match(party, /vatId: COMPANY\.vatId/);
	assert.match(party, /COMPANY\.address/);
	assert.doesNotMatch(orders, /`VEL-\$\{year\}/);
	assert.match(orders, /BANK_PUBLIC_NUMBER_PREFIX/);
	assert.match(orders, /prefix && prefix !== "VEL" \? prefix : "BRQ"/);
	for (const source of [orders, documents]) {
		assert.doesNotMatch(source, /to be confirmed by the seller/i);
		assert.match(source, /Seller registration: \$\{party\.registration\} · VAT \$\{party\.vatId\}/);
	}
});

test("document correction keeps receipts, balances and audit history intact", async () => {
	const correction = read("app/api/bank-transfer/admin/route.ts");
	const helper = read("lib/bank-document-corrections.ts");
	const db = newDb();
	const { Pool: TestPool } = db.adapters.createPg();
	const pool = new TestPool();
	db.public.registerFunction({
		name: "now",
		returns: db.public.getType("timestamptz"),
		implementation: () => new Date(),
	});
	db.public.none(`CREATE TABLE users (id uuid PRIMARY KEY, tokens int NOT NULL);
		CREATE TABLE bank_orders (id uuid PRIMARY KEY, public_number text, status text, seller jsonb, tokens int NOT NULL, credited_tokens int, updated_at timestamptz NOT NULL);
		CREATE TABLE bank_order_documents (id uuid PRIMARY KEY, order_id uuid, kind text, doc_number text UNIQUE, version int NOT NULL, payload jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now());
		CREATE TABLE bank_document_revisions (id uuid PRIMARY KEY, order_id uuid, kind text, from_document_id uuid, document_id uuid, reason text, actor_email text, created_at timestamptz NOT NULL DEFAULT now());
		CREATE TABLE bank_audit_log (id uuid PRIMARY KEY, order_id uuid, actor_email text, action text, detail jsonb, created_at timestamptz NOT NULL DEFAULT now());
		CREATE TABLE bank_payments (id uuid PRIMARY KEY);
		CREATE TABLE bank_refunds (id uuid PRIMARY KEY);
		CREATE TABLE token_lots (id uuid PRIMARY KEY);
		CREATE TABLE token_transactions (id uuid PRIMARY KEY);`);
	const userId = "11111111-1111-4111-8111-111111111111";
	const orderId = "22222222-2222-4222-8222-222222222222";
	db.public.none(`INSERT INTO users VALUES ('${userId}',1000);
		INSERT INTO bank_orders VALUES ('${orderId}','VEL-2026-000001','credited','{"legalName":"Velora AI","address":"Old address"}',1000,1000,'2026-12-25');
		INSERT INTO bank_order_documents VALUES ('33333333-3333-4333-8333-333333333331','${orderId}','confirmation','OC-1',1,'{"old":true}','2026-12-25'),
			('33333333-3333-4333-8333-333333333332','${orderId}','invoice','INV-1',1,'{}','2026-12-25'),
			('33333333-3333-4333-8333-333333333333','${orderId}','receipt','PAY-1',1,'{}','2026-12-25');
		INSERT INTO bank_payments VALUES ('44444444-4444-4444-8444-444444444444');
		INSERT INTO bank_audit_log (id,order_id,actor_email,action,detail) VALUES ('55555555-5555-4555-8555-555555555555','${orderId}','admin@example.com','order.credited','{}');`);
	const beforePayments = db.public.many("SELECT * FROM bank_payments");
	const decimals = { payment: beforePayments, docs: db.public.many("SELECT * FROM bank_order_documents ORDER BY kind"), order: db.public.many("SELECT * FROM bank_orders") };
	await reissueOrderDocuments(pool, orderId, "admin@example.com", SELLER_CORRECTION_REASON);
	const current = db.public.many("SELECT kind,doc_number,version,payload FROM bank_order_documents ORDER BY version DESC,created_at DESC");
	const latest = new Map([...current].sort((a, b) => a.version - b.version).map((row) => [row.kind, row]));
	assert.equal(latest.size, 3);
	for (const doc of latest.values()) {
		assert.equal(doc.version, 2);
		const parsed = typeof doc.payload === "string" ? JSON.parse(doc.payload) : doc.payload;
		assert.equal(parsed.seller.vatId, COMPANY.vatId);
		assert.equal(parsed.seller.legalName, COMPANY.name);
		assert.equal(parsed.seller.address, COMPANY.address);
	}
	assert.deepEqual(db.public.many("SELECT * FROM bank_payments"), decimals.payment);
	assert.deepEqual([...db.public.many("SELECT * FROM bank_order_documents WHERE version=1 ORDER BY kind")].map((doc) => ({ ...doc, created_at: new Date(doc.created_at).toISOString() })).sort((a, b) => a.kind.localeCompare(b.kind)), decimals.docs.map((doc) => ({ ...doc, created_at: new Date(doc.created_at).toISOString() })).sort((a, b) => a.kind.localeCompare(b.kind)));
	assert.deepEqual(db.public.many("SELECT * FROM bank_orders"), decimals.order);
	assert.equal(db.public.many("SELECT * FROM bank_document_revisions").length, 3);
	const once = db.public.many("SELECT * FROM bank_order_documents");
	const repeat = await reissueOrderDocuments(pool, orderId, "admin@example.com", SELLER_CORRECTION_REASON);
	assert.equal(repeat.unchanged, true);
	assert.deepEqual(db.public.many("SELECT * FROM bank_order_documents"), once);
	assert.equal(db.public.many("SELECT * FROM bank_audit_log WHERE action='documents.reissued'").length, 1);
	assert.equal(db.public.many("SELECT * FROM bank_audit_log WHERE action='order.credited'").length, 1);
	const failedOrderId = "22222222-2222-4222-8222-222222222223";
	db.public.none(`INSERT INTO bank_orders VALUES ('${failedOrderId}','VEL-2','credited','{}',1000,1000,'2026-12-25')`);
	await assert.rejects(() => reissueOrderDocuments(pool, failedOrderId, "admin@example.com", SELLER_CORRECTION_REASON), /All three original documents/);
	assert.equal(db.public.many("SELECT * FROM bank_order_documents").filter((row) => row.order_id === failedOrderId).length, 0);
	assert.equal(db.public.many("SELECT * FROM bank_document_revisions").filter((row) => row.order_id === failedOrderId).length, 0);
	assert.match(helper, /FOR UPDATE/);
	assert.match(helper, /ORDER BY version DESC, created_at DESC/);
	assert.match(helper, /Number\(doc\.version\)/);
	assert.match(helper, /`\$\{from\.doc_number\}-R\$\{next\}`, next, JSON\.stringify\(payload\)/);
	assert.match(helper, /bank_document_revisions/);
	assert.match(helper, /documents\.reissued/);
	assert.doesNotMatch(helper, /UPDATE (users|bank_payments|bank_refunds|token_lots|token_transactions|bank_orders)|INSERT INTO token_|UPDATE token_/);
	assert.match(helper, /revisions\.some\(\(row: any\) => row\.reason === reason\)/);
	assert.match(helper, /SELECT \* FROM bank_order_documents WHERE order_id=\$1 ORDER BY version DESC, created_at DESC/);
	assert.match(correction, /if \(!admin\)[\s\S]*?action === "reissue-documents"[\s\S]*?reissueOrderDocuments\(pool, parsed\.data\.orderId, admin\.email, parsed\.data\.reason\)/);
});

test("Documents and Dossier read the current revision, never a random old copy", () => {
	const orders = read("app/api/bank-transfer/orders/route.ts");
	const dossier = read("lib/bank-transfer.ts");
	const documents = read("app/api/bank-transfer/documents/route.ts");
	assert.match(orders, /SELECT DISTINCT ON \(kind\) \* FROM bank_order_documents WHERE order_id=\$1 ORDER BY kind,version DESC,created_at DESC/);
	assert.match(orders, /SELECT \* FROM bank_order_documents WHERE order_id=\$1 ORDER BY kind,version DESC,created_at DESC/);
	assert.match(dossier, /SELECT DISTINCT ON \(kind\) \* FROM bank_order_documents WHERE order_id=\$1 ORDER BY kind,version DESC,created_at DESC/);
	assert.match(documents, /d\.doc_number,d\.version/);
	assert.match(documents, /kind='invoice' ORDER BY version DESC, created_at DESC LIMIT 1/);
});

test("French address survives in generated confirmation and receipt PDFs", async () => {
	const bytes = textPdf("Receipt", [`Seller: BRENQ, ${COMPANY.address}`]);
	const source = bytes.toString("latin1");
	assert.match(source, /\/Encoding \/WinAnsiEncoding/);
	assert.ok(source.includes(`<${Buffer.from(`Seller: BRENQ, ${COMPANY.address}`, "latin1").toString("hex").toUpperCase()}> Tj`));
	assert.ok(COMPANY.address.includes("Vaccarès") && COMPANY.address.includes("Nîmes"));
});

test("seller correction covers all three originals and adds no new payment or token event", () => {
	const helper = read("lib/bank-document-corrections.ts");
	assert.match(helper, /All three original documents are required for the seller-details correction/);
	assert.match(helper, /for \(const kind of \["confirmation", "invoice", "receipt"\] as const\)/);
	assert.doesNotMatch(helper, /grantTokens|deliverPurchaseReceipt|sendPlainMail|INSERT INTO bank_payments|INSERT INTO token_lots/);
});
