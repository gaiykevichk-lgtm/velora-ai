import { NextResponse } from "next/server";

export const runtime = "nodejs";
export async function POST() {
	return NextResponse.json({ error: "Card payments are not available." }, { status: 404 });
}
