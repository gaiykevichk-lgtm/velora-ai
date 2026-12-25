import { type NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { adminSessionCookie, adminSessionToken } from "@/lib/admin-auth";
import { validAdminCredentials } from "@/lib/admin";

export const runtime = "nodejs";

const schema = z.object({
	email: z.string().email().max(254),
	password: z.string().min(1).max(128),
});

export async function POST(req: NextRequest) {
	const parsed = schema.safeParse(await req.json().catch(() => null));
	if (!parsed.success)
		return NextResponse.json({ error: "Invalid credentials." }, { status: 401 });
	if (!validAdminCredentials(parsed.data.email, parsed.data.password))
		return NextResponse.json({ error: "Invalid credentials." }, { status: 401 });
	const token = adminSessionToken();
	const response = NextResponse.json({ ok: true });
	response.headers.set("Cache-Control", "no-store");
	response.cookies.set(adminSessionCookie, token, {
		httpOnly: true,
		secure: process.env.NODE_ENV === "production",
		sameSite: "strict",
		path: "/",
		maxAge: 12 * 3600,
	});
	return response;
}

export async function DELETE() {
	const response = NextResponse.json({ ok: true });
	response.headers.set("Cache-Control", "no-store");
	response.cookies.set(adminSessionCookie, "", {
		httpOnly: true,
		secure: process.env.NODE_ENV === "production",
		sameSite: "strict",
		path: "/",
		maxAge: 0,
	});
	return response;
}
