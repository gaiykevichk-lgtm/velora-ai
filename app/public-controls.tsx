"use client";
import { useState, useEffect, useMemo } from "react";
import { COMPANY, TOKENS_PER_EUR } from "@/lib/company";
export function CookiePreferences() {
	const [open, setOpen] = useState(false);
	useEffect(() => {
		setOpen(!localStorage.getItem("brenq-cookie-preferences"));
	}, []);
	function save() {
		localStorage.setItem(
			"brenq-cookie-preferences",
			JSON.stringify({
				necessary: true,
				optional: false,
				updatedAt: new Date().toISOString(),
			}),
		);
		setOpen(false);
	}
	return (
		<>
			<button className="v-text-button" onClick={() => setOpen(true)}>
				Cookie preferences
			</button>
			{open && (
				<section className="v-cookie" aria-label="Cookies and privacy">
					<h2>Cookies & Privacy</h2>
					<p>
						Essential cookies keep your account secure. No optional analytics or
						marketing cookies are currently enabled.
					</p>
					<p>Strictly necessary: always active</p>
					<div>
						<button className="v-button" onClick={save}>
							Save my settings
						</button>
						<button className="v-outline" onClick={save}>
							Decline optional cookies
						</button>
					</div>
				</section>
			)}
		</>
	);
}
export function TokenEstimator() {
	const [eur, setEur] = useState(20);
	const tokens = useMemo(() => eur * TOKENS_PER_EUR, [eur]);
	return (
		<section
			className="v-section v-estimator"
			aria-label="Token cost estimator"
		>
			<span className="v-eyebrow">TOKEN ESTIMATOR</span>
			<h2>
				Preview your <span>token amount</span>
			</h2>
			<p className="v-intro">
				Select an amount to see how many tokens it corresponds to. Tokens are
				credited after your payment is confirmed: by card checkout or by bank
				transfer order.
			</p>
			<div className="v-estimator-card">
				<div className="v-estimator-values">
					<div>
						<div className="v-eyebrow">AMOUNT</div>
						<div className="v-estimator-amount">€{eur}</div>
					</div>
					<div>
						<div className="v-eyebrow">TOKENS</div>
						<div className="v-estimator-amount">
							{tokens.toLocaleString("en-US")}
						</div>
					</div>
				</div>
				<label htmlFor="token-estimator-range">
					Choose an amount between €2 and €2,500
				</label>
				<input
					id="token-estimator-range"
					type="range"
					min={2}
					max={2500}
					step={1}
					value={eur}
					onChange={(e) => {
						const next = Number(e.target.value) || 2;
						setEur(Math.max(2, Math.min(2500, next)));
					}}
				/>
				<p className="v-small">
					Rate: {TOKENS_PER_EUR} tokens per €1 — the same conversion as the
					packages (€20 = 2,000 tokens, €100 = 10,000 tokens). Tokens are valid
					for 12 months after they are credited. Buy in your account: {COMPANY.name}
					{" "}confirms card payments through Infini and credits bank transfers
					after the money is received.
				</p>
				<a className="v-button" href="/studio?mode=video&topup=open">
					Buy {tokens.toLocaleString("en-US")} tokens ↗
				</a>
			</div>
		</section>
	);
}
export function ContactForm() {
	const [status, setStatus] = useState("");
	return (
		<section className="v-section v-contact" id="contact">
			<div>
				<span className="v-eyebrow">CONTACTS</span>
				<h2>
					Start your
					<br />
					<span>Project</span>
				</h2>
				<p>Questions about the platform? Contact {COMPANY.name}.</p>
				<a href={`mailto:${COMPANY.email}`}>{COMPANY.email} ↗</a>
			</div>
			<form
				onSubmit={async (e) => {
					e.preventDefault();
					const form = e.currentTarget;
					const data = new FormData(form);
					setStatus("Sending…");
					try {
						const phone = String(data.get("phone") ?? "").trim();
						const r = await fetch("/api/contact", {
							method: "POST",
							headers: { "Content-Type": "application/json" },
							body: JSON.stringify({
								name: data.get("name"),
								email: data.get("email"),
								message: `${phone ? `Phone: ${phone}\n\n` : ""}${data.get("comment")}`,
							}),
						});
						const body = await r.json().catch(() => ({}));
						if (!r.ok) throw new Error(body.error || "Your message could not be sent.");
						form.reset();
						setStatus("Thank you. Your message has been sent; we will reply by email.");
					} catch (err) {
						setStatus((err as Error).message);
					}
				}}
			>
				<label>
					Your name
					<input name="name" autoComplete="name" required maxLength={120} />
				</label>
				<label>
					Phone
					<input name="phone" type="tel" autoComplete="tel" maxLength={40} />
				</label>
				<label>
					Your e-mail
					<input
						name="email"
						type="email"
						autoComplete="email"
						required
						maxLength={254}
					/>
				</label>
				<label>
					Your comment
					<textarea name="comment" required maxLength={4000} rows={4} />
				</label>
				<p className="v-small">
					Your message is sent to {COMPANY.name} by email. See our{" "}
					<a href="/privacy-policy">Privacy Policy</a>.
				</p>
				<button className="v-button" type="submit">
					Send ↗
				</button>
				<p role="status">{status}</p>
			</form>
		</section>
	);
}
