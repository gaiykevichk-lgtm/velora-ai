// Invoice orders: users place an order, an administrator invoices and credits tokens.
// Admin access is granted by email allowlist via ADMIN_EMAILS (comma-separated).
import { timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { adminSessionCookie, hasAdminSession } from "./admin-auth";
import { user } from "./auth";

export function adminEmails(): string[] {
	return (process.env.ADMIN_EMAILS ?? "")
		.split(",")
		.map((v) => v.toLowerCase().trim())
		.filter(Boolean);
}

export async function adminUser() {
	const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
	if (email && hasAdminSession((await cookies()).get(adminSessionCookie)?.value))
		return { id: "admin-credentials", email, tokens: 0, email_verified: true };
	const account = await user();
	if (!account) return null;
	if (!adminEmails().includes(account.email.toLowerCase())) return null;
	return account;
}

export function validAdminCredentials(
	email: string,
	password: string,
	environment: Record<string, string | undefined> = process.env,
) {
	const expectedEmail = environment.ADMIN_EMAIL?.trim().toLowerCase();
	const expectedPassword = environment.ADMIN_PASSWORD;
	if (!expectedEmail || !expectedPassword) return false;
	if (email.trim().toLowerCase() !== expectedEmail) return false;
	const supplied = Buffer.from(password);
	const expected = Buffer.from(expectedPassword);
	return supplied.length === expected.length && timingSafeEqual(supplied, expected);
}
