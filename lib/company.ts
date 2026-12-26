// Single source of truth for operator details shown across the site.
export const COMPANY = {
	name: "BRENQ",
	registration: "133 906 503 R.C.S. Nîmes",
	vatId: "FR71133906503",
	country: "France",
	address: "3 rue du Vaccarès, 30900 Nîmes, France",
	email: "contact@brenqai.com",
	phone: "+33 9 18 72 99 47",
	phoneHref: "tel:+33918729947",
	supportHours: "Monday–Friday, 09:00–18:00 (Paris time)",
	platformName: "BRENQ AI",
	platformUrl: "https://brenqai.com",
} as const;

// Rate derived from the agreed packages (€20 = 2,000 and €100 = 10,000).
export const TOKENS_PER_EUR = 100;
