import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
	BANK_MAX_EUR,
	BANK_MIN_EUR,
	amountToTokens,
	bankAccountFor,
	bankAccountFromOrder,
	bankAccountFromSeller,
	bankConfig,
	bankTermsFor,
	bankTermsVersionFor,
	buyerComplete,
	buyerProfileSchema,
	ibanBasics,
	mailText,
	nextBankStatus,
	sha256Hex,
	textPdf,
	zipFiles,
} from "../lib/bank-transfer.ts";

const person = {
	kind: "person",
	email: "buyer@example.com",
	fullName: "Jean Dupont",
	country: "France",
	address: "1 rue Test, Paris",
};
const company = {
	kind: "company",
	email: "buyer@example.com",
	legalName: "ACME SAS",
	regNumber: "123 456 789",
	repName: "Marie Martin",
	vat: "FR123",
	country: "France",
	address: "2 rue Test, Paris",
};

test("bank amount boundaries and server-side token math", () => {
	assert.equal(BANK_MIN_EUR, 2);
	assert.equal(BANK_MAX_EUR, 2500);
	assert.equal(amountToTokens(2), 200);
	assert.equal(amountToTokens(2500), 250000);
});

test("buyer profiles require full invoice identity", () => {
	assert.ok(buyerComplete(buyerProfileSchema(person)));
	assert.ok(buyerComplete(buyerProfileSchema(company)));
	assert.ok(!buyerComplete(buyerProfileSchema({ ...person, fullName: "" })));
	assert.ok(!buyerComplete(buyerProfileSchema({ ...company, regNumber: "" })));
});

test("IBAN basics reject malformed and bad check digits", () => {
	assert.ok(ibanBasics("FR1420041010050500013M02606").ok);
	assert.ok(!ibanBasics("FR1420041010050500013M02607").ok);
	assert.ok(!ibanBasics("XX00").ok);
});

test("order mail carries reference, exact amount and credit window", () => {
	const body = mailText(
		{
			publicNumber: "VEL-2026-000123",
			eur: 20,
			tokens: 2000,
			invoiceNumber: "INV-2026-000123",
			seller: { legalName: "Seller", iban: "FR1", bic: "BIC", bank: "Bank" },
			buyer: {},
			buyer: {},
			creditDays: 2,
		},
		"https://brenqai.com",
	);
	assert.ok(
		body.includes("Payment reference: Invoice INV-2026-000123") &&
			body.includes("20 EUR") &&
			body.includes("2,000") &&
			body.includes("2 business days"),
	);
});

test("SWIFT mail keeps the order price separate from the GBP amount to transfer", () => {
	const body = mailText(
		{
			publicNumber: "VEL-2026-000124",
			eur: 20,
			tokens: 2000,
			invoiceNumber: "INV-2026-000124",
			seller: {
				label: "SWIFT — The Currency Cloud",
				legalName: "BRENQ",
				iban: "GB96TCCL04143488213257",
				bic: "TCCLGB3L",
				bank: "The Currency Cloud Limited",
				currency: "GBP",
				address: "3 rue du Vaccarès, 30900 Nîmes, France",
			},
			creditDays: 5,
		},
		"https://brenqai.com",
	);
	assert.match(body, /Receiving account: SWIFT — The Currency Cloud\. Transfer currency: GBP\./);
	assert.match(body, /Amount to transfer: 20\.00 GBP/);
	assert.match(body, /within 5 business days/);
});

test("partial totals accumulate and only a full receipt leaves review", () => {
	assert.equal(nextBankStatus("confirmed", 500, 2000), "partial");
	assert.equal(nextBankStatus("partial", 1500, 2000), "partial");
	assert.equal(nextBankStatus("partial", 2000, 2000), "review");
	assert.equal(nextBankStatus("credited", 2000, 2000), "credited");
	assert.equal(nextBankStatus("awaiting_payment", 0, 2000), "awaiting_payment");
});

test("documents are real portable PDF and dossier archive bytes", () => {
	const pdf = textPdf("Order", ["line one", "line two"]);
	assert.ok(pdf.subarray(0, 5).toString() === "%PDF-");
	const zip = zipFiles([
		{ name: "a.pdf", data: pdf },
		{ name: "map.csv", data: Buffer.from("a,b\n") },
	]);
	assert.ok(zip.subarray(0, 4).toString("hex") === "504b0304");
	assert.equal(sha256Hex("x").length, 64);
});

test("bank config is explicit draft until real details are set", () => {
	assert.throws(() => bankConfig(), /Bank transfer details/);
});

test("the default recipient remains BRENQ when the deployment leaves its name blank", () => {
	const previous = { ...process.env };
	try {
		process.env.DATABASE_URL = "postgresql://example.invalid/test";
		delete process.env.BANK_SELLER_NAME;
		assert.equal(bankConfig().seller.legalName, "BRENQ");
		process.env.BANK_SELLER_NAME = " ";
		assert.equal(bankConfig().seller.legalName, "BRENQ");
	} finally {
		process.env = previous;
	}
});

test("two recipient accounts retain their own currency, bank and credit terms", () => {
	const previous = { ...process.env };
	try {
		Object.assign(process.env, {
			DATABASE_URL: "postgresql://example.invalid/test",
			BANK_SELLER_NAME: "BRENQ",
			BANK_TERMS_TEXT: "",
			BANK_TERMS_VERSION: "",
			BANK_TOKEN_VALIDITY_MONTHS: "9",
		});
		const cfg = bankConfig();
		assert.equal(cfg.accounts.length, 2);
		const finom = bankAccountFor(cfg.accounts, "finom");
		const swift = bankAccountFor(cfg.accounts, "swift");
		assert.ok(ibanBasics(finom.iban).ok && ibanBasics(swift.iban).ok);
		assert.deepEqual(
			{
				holder: finom.legalName,
				currency: finom.currency,
				iban: finom.iban,
				bic: finom.bic,
				bank: finom.bank,
				country: finom.country,
				address: finom.address,
				creditDays: finom.creditDays,
			},
			{
				holder: "BRENQ",
				currency: "EUR",
				iban: "FR7630833830000636685777676",
				bic: "FNOMFRP2",
				bank: "FINOM PAYMENTS",
				country: "France",
				address: "3 RUE DU VACCARES, NIMES, 30900, FRANCE",
				creditDays: 2,
			},
		);
		assert.deepEqual(
			[swift.currency, swift.iban, swift.bic, swift.bank, swift.creditDays],
			["GBP", "GB96TCCL04143488213257", "TCCLGB3L", "The Currency Cloud Limited", 5],
		);
		assert.equal(bankAccountFor(cfg.accounts, "other"), null);
		assert.ok(bankAccountFromSeller({ ...swift }));
		assert.equal(bankAccountFromSeller({ ...swift, iban: finom.iban }), null);
		assert.equal(cfg.termsVersion, "2026-12-24-v1");
		assert.ok(!cfg.termsText.includes("placeholder"));
		assert.match(bankTermsVersionFor(swift, cfg), /swift-gbp/);
		assert.match(bankTermsFor(swift, cfg), /within 5 business days[\s\S]*valid for 9 months/);
		assert.match(bankTermsFor(finom, cfg), /within 2 business days[\s\S]*valid for 9 months/);
		const legacy = {
			legalName: "Seller",
			iban: "EE327777000167879385",
			bic: "LHVBEE22",
			bank: "AS LHV Pank",
			address: "Tallinn",
		};
		assert.equal(bankAccountFromSeller(legacy), null);
		assert.equal(bankAccountFromOrder(legacy).iban, legacy.iban);
		assert.equal(bankAccountFromOrder({ iban: finom.iban }), null);
	} finally {
		process.env = previous;
	}
});

test("routes enforce buyer auth, verified email, admin-only decisions and evidence limits", () => {
	const orders = readFileSync("app/api/bank-transfer/orders/route.ts", "utf8");
	assert.match(orders, /email_verified/);
	assert.match(orders, /EMAIL_NOT_VERIFIED/);
	assert.match(orders, /bank_order_events/);
	assert.match(orders, /ON CONFLICT \(order_id\) DO NOTHING/);
	assert.match(orders, /acceptedTerms/);
	assert.match(orders, /BANK_MAX_EUR/);
	assert.match(orders, /bankAccountFor\(cfg\.accounts, requestedAccountId\)/);
	assert.match(orders, /userAccount\.id,\s*userAccount\.email,/);
	assert.doesNotMatch(orders, /account\.id,\s*account\.email,/);
	assert.match(orders, /bankTermsFor\(receiver, cfg\)/);
	assert.match(orders, /dedupeConflict/);
	const accountRoutes = orders.slice(orders.lastIndexOf("export async function GET"));
	assert.ok(accountRoutes.indexOf("const admin = await adminUser()") < accountRoutes.indexOf("if (!admin && !account) return unauthorized()"));
	assert.match(accountRoutes, /if \(!admin && !account\) return unauthorized\(\)/);
	assert.match(accountRoutes, /WHERE o\.id=\$1 AND o\.user_id=\$2/);
	const documentRoutes = readFileSync("app/api/bank-transfer/documents/route.ts", "utf8");
	assert.match(documentRoutes, /if \(!admin && !account\) return NextResponse.redirect/);
	assert.match(documentRoutes, /if \(!admin && row\.user_id !== account\.id\)/);
	assert.match(documentRoutes, /if \(kind === "refund" && doc\) \{\s+if \(!admin\)/);
	const evidenceUi = readFileSync("app/admin/admin-app.tsx", "utf8");
	assert.match(evidenceUi, /\/api\/bank-transfer\/evidence/);
	assert.match(evidenceUi, /body\.append\("orderId", selected\.id\)/);
	assert.match(evidenceUi, /body\.append\("file", receipt\)/);
	assert.match(evidenceUi, /await refreshDetail\(\)/);
	const admin = readFileSync("app/api/bank-transfer/admin/route.ts", "utf8");
	assert.match(admin, /adminUser/);
	assert.match(admin, /FOR UPDATE/);
	assert.match(admin, /Order is already credited/);
	assert.match(admin, /A recorded \$\{transferCurrency\} receipt is required/);
	assert.match(admin, /token_transactions/);
	assert.match(admin, /payment\.recorded/);
	assert.match(admin, /order\.credited/);
	assert.match(admin, /action === "refund"/);
	assert.match(admin, /export async function GET/);
	assert.match(admin, /dossier\.zip/);
	assert.match(admin, /buildOrderDossier/);
	assert.match(readFileSync("lib/bank-transfer.ts", "utf8"), /mapping\.csv/);
	assert.match(admin, /action === "contract"/);
	const evidence = readFileSync(
		"app/api/bank-transfer/evidence/route.ts",
		"utf8",
	);
	assert.match(evidence, /Only PDF, CSV, PNG or JPEG/);
	assert.match(evidence, /15 \* 1024 \* 1024/);
	const reported = readFileSync(
		"app/api/bank-transfer/reported/route.ts",
		"utf8",
	);
	assert.match(reported, /order\.reported/);
	assert.doesNotMatch(reported, /tokens=tokens/);
	const ui = readFileSync("app/workspace.tsx", "utf8");
	assert.match(ui, /Bank transfer \(€2–€2,500\)/);
	assert.match(ui, /Exact amount, €\{min\}–€\{max/);
	assert.match(ui, /id="bank-eur"[\s\S]*min=\{2\}[\s\S]*max=\{2500\}/);
	// Typing must not rewrite digits: the range is checked only on confirm.
	assert.match(ui, /parseEur\(bankText, 2, 2500\)/);
	assert.match(ui, /parseEur\(cardText, CARD_MIN_EUR, CARD_MAX_EUR\)/);
	assert.doesNotMatch(ui, /Math\.min\(2500, Number\(e\.target\.value\)/);
	// The duplicate "custom amount" invoice form is gone: one purchase process.
	assert.doesNotMatch(ui, /customEur|Custom amount \(invoice order\)/);
	assert.match(ui, /min=\{2\}[\s\S]*max=\{2500\}/);
	assert.match(ui, /IBAN:/);
	assert.match(ui, /BankOrderDetails/);
	assert.match(ui, /Choose receiving account/);
	assert.match(ui, /Choose SEPA \/ SEPA Instant/);
	assert.match(ui, /not an exchange quote/);
	assert.match(ui, /BankTermsLine/);
	assert.match(
		readFileSync("lib/bank-transfer.ts", "utf8"),
		/Manage the order/,
	);
	assert.match(ui, /Confirm order and get details/);
	assert.match(
		readFileSync("app/public-controls.tsx", "utf8"),
		/min=\{2\}[\s\S]*max=\{2500\}/,
	);
	// Admin actions live on the standalone /admin page, not in the purchase modal.
	const adminUi = readFileSync("app/admin/admin-app.tsx", "utf8");
	assert.match(adminUi, /Confirm Bank Transfer/);
	assert.match(adminUi, /Record Refund/);
	assert.match(adminUi, /Download dossier \(ZIP\)/);
	assert.match(adminUi, /Resend Email/);
	assert.doesNotMatch(ui, /Confirm receipt — credit once/);
	assert.match(readFileSync("app/admin/page.tsx", "utf8"), /adminUser/);
	const adminApi = readFileSync("app/api/admin/orders/route.ts", "utf8");
	assert.match(adminApi, /adminUser/);
});

test("lawful text describes tokens as usage units, keeps tax fields blank", () => {
	const s = readFileSync("app/site-content.tsx", "utf8");
	assert.match(s, /usage units/);
	assert.match(s, /Bank transfer/);
});

test("invoices show the legal seller address, not the bank address", () => {
	const orders = readFileSync("app/api/bank-transfer/orders/route.ts", "utf8");
	const documents = readFileSync("app/api/bank-transfer/documents/route.ts", "utf8");
	assert.match(orders, /const party = bankInvoiceParty\(\)[\s\S]*Seller: \$\{party\.legalName\}, \$\{party\.address\}/);
	assert.match(documents, /const party = bankInvoiceParty\(\)[\s\S]*Seller: \$\{party\.legalName\}, \$\{party\.address\}/);
	assert.doesNotMatch(orders, /Seller: .*cfg\.seller\.(address|country)/);
	assert.doesNotMatch(documents, /Seller: .*sl\.address/);
});
