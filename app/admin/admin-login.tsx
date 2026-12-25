"use client";

import { useState } from "react";

export function AdminLogin() {
	const [error, setError] = useState("");
	const [busy, setBusy] = useState(false);

	async function submit(event: React.FormEvent<HTMLFormElement>) {
		event.preventDefault();
		setBusy(true);
		setError("");
		const fields = new FormData(event.currentTarget);
		try {
			const response = await fetch("/api/admin/auth", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ email: fields.get("email"), password: fields.get("password") }),
			});
			if (response.ok) {
				window.location.reload();
				return;
			}
			setError("Invalid email or password.");
		} catch {
			setError("Could not reach the server. Try again.");
		} finally {
			setBusy(false);
		}
	}

	return (
		<main className="grid min-h-screen place-items-center bg-[#090614] p-6 text-white">
			<form
				onSubmit={submit}
				className="w-full max-w-sm space-y-4 rounded-2xl border border-[#2a1f4d] bg-[#160f2b] p-7"
			>
				<h1 className="text-2xl font-black">BRENQ Admin</h1>
				<label className="block text-xs font-bold uppercase">Email
					<input
						name="email"
						type="email"
						autoComplete="username"
						required
						className="mt-2 block w-full rounded-lg bg-[#090614] p-3 text-sm"
					/>
				</label>
				<label className="block text-xs font-bold uppercase">Password
					<input
						name="password"
						type="password"
						autoComplete="current-password"
						required
						className="mt-2 block w-full rounded-lg bg-[#090614] p-3 text-sm"
					/>
				</label>
				{error && <p role="alert" className="text-sm text-[#ff9988]">{error}</p>}
				<button type="submit" disabled={busy} className="w-full rounded-lg bg-[#7c3aed] p-3 font-bold">
					{busy ? "Signing in…" : "Sign in"}
				</button>
			</form>
		</main>
	);
}
