import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
	formatParisDate,
	formatParisDateTime,
	parisIsoDate,
} from "../lib/bank-transfer.ts";

test("accounting dates are shown in Paris time with the zone", () => {
	// 13:50 UTC on 3 Dec is 14:50 in Paris (CET, UTC+1).
	const credited = new Date("2026-12-03T13:50:42Z");
	assert.match(formatParisDateTime(credited), /3 December 2026.*14:50.*CET/);
	assert.equal(parisIsoDate(credited), "2026-12-03");
	assert.equal(formatParisDate(new Date("2026-12-01T13:07:45Z")), "1 December 2026");
});

test("receipt email and PDF take the date from the credit event, not the order", () => {
	const delivery = readFileSync("lib/receipt-delivery.ts", "utf8");
	assert.match(delivery, /action='order\.credited'/);
	assert.doesNotMatch(delivery, /o\.confirmed_at AS credit_date/);
	const documents = readFileSync("app/api/bank-transfer/documents/route.ts", "utf8");
	assert.match(documents, /Tokens credited on:/);
	assert.match(documents, /action='order\.credited'/);
});

test("every bank order email is logged and resend never credits tokens", () => {
	const admin = readFileSync("app/api/bank-transfer/admin/route.ts", "utf8");
	const resend = admin.slice(admin.indexOf('action === "resend-receipt"'), admin.indexOf('action === "email-status"'));
	assert.match(resend, /deliverPurchaseReceipt\("bank", parsed\.data\.orderId, \{\s*resend: true/);
	assert.doesNotMatch(resend, /grantTokens|token_transactions|UPDATE bank_orders/);
	const delivery = readFileSync("lib/receipt-delivery.ts", "utf8");
	assert.match(delivery, /recordBankEmail/);
	assert.match(readFileSync("app/api/bank-transfer/orders/route.ts", "utf8"), /kind: "order"/);
	const statuses = readFileSync("lib/email-log.ts", "utf8");
	assert.match(statuses, /state === "delivered"|event === "delivered"/);
});
