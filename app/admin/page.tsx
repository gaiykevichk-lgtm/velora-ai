import { adminUser } from "@/lib/admin";
import { AdminApp } from "./admin-app";
import { AdminLogin } from "./admin-login";

export const dynamic = "force-dynamic";

export const metadata = { title: "Admin — BRENQ AI" };

export default async function AdminPage() {
	const admin = await adminUser();
	if (!admin) return <AdminLogin />;
	return <AdminApp email={admin.email} />;
}
