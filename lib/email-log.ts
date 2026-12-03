import { randomUUID } from "node:crypto";

type Db = { query: (sql: string, args?: unknown[]) => Promise<any> };

export type BankEmailInput = {
	orderId: string;
	kind: "order" | "receipt";
	to: string;
	subject: string;
	body: string;
	html?: string;
	providerId?: string | null;
	state: string;
	error?: string;
};

// Every email sent for a bank order is kept with its real content and provider id.
export async function recordBankEmail(db: Db, input: BankEmailInput) {
	await db.query(
		"INSERT INTO bank_email_log (id,order_id,kind,to_email,subject,body,html,provider_id,state,error) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)",
		[
			randomUUID(),
			input.orderId,
			input.kind,
			input.to.slice(0, 254),
			input.subject.slice(0, 300),
			input.body,
			input.html ?? "",
			input.providerId ?? null,
			input.state,
			(input.error ?? "").slice(0, 500),
		],
	);
}

// Status comes from the provider's last event. "Accepted by the provider" is
// only "sent"; it becomes "delivered" only when Resend reports delivery.
const FAILED_EVENTS = new Set([
	"bounced",
	"complained",
	"failed",
	"suppressed",
	"canceled",
]);
export function stateFromResendEvent(event: string | null | undefined) {
	if (!event) return null;
	if (event === "delivered") return "delivered";
	if (FAILED_EVENTS.has(event)) return "failed";
	return "sent";
}

// Only messages that Resend actually accepted have a real provider id.
function providerMessageId(id: string | null) {
	return Boolean(id) && !/^(log|mail)-/.test(id as string);
}

export async function refreshEmailStatuses(db: Db, orderId: string) {
	const apiKey = process.env.RESEND_API_KEY?.trim();
	if (!apiKey) throw new Error("Email provider is not configured.");
	const rows = (
		await db.query(
			"SELECT id,provider_id,state,last_event FROM bank_email_log WHERE order_id=$1",
			[orderId],
		)
	).rows.filter((r: any) => providerMessageId(r.provider_id));
	let updated = 0;
	let unavailable = 0;
	for (const row of rows) {
		const res = await fetch(
			`https://api.resend.com/emails/${encodeURIComponent(row.provider_id)}`,
			{ headers: { Authorization: `Bearer ${apiKey}` } },
		).catch(() => null);
		if (!res?.ok) {
			unavailable++;
			continue;
		}
		const data = (await res.json()) as { last_event?: string | null };
		const event = data.last_event ?? null;
		const state = stateFromResendEvent(event) ?? row.state;
		if (event !== row.last_event || state !== row.state) {
			await db.query(
				"UPDATE bank_email_log SET last_event=$2,last_event_at=now(),state=$3 WHERE id=$1",
				[row.id, event, state],
			);
			updated++;
		}
	}
	return { checked: rows.length, updated, unavailable };
}
