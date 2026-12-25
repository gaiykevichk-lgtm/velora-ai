import { createHmac, timingSafeEqual } from "node:crypto";

export const adminSessionCookie = "brenq_admin";

function expectedSession() {
	const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
	const password = process.env.ADMIN_PASSWORD;
	if (!email || !password) return null;
	return createHmac("sha256", password).update(`BRENQ admin session:${email}`, "utf8").digest();
}

export function adminSessionToken() {
	const expected = expectedSession();
	if (!expected) throw new Error("Admin credentials are not configured.");
	return expected.toString("base64url");
}

export function hasAdminSession(token: string | undefined) {
	const expected = expectedSession();
	if (!token || !expected) return false;
	const actual = Buffer.from(token, "base64url");
	return actual.length === expected.length && timingSafeEqual(actual, expected);
}
