// Single source of truth for operator details shown across the site.
export const COMPANY = {
	name: "BRENQ SAS",
	registration: "RCS Paris — number to be confirmed",
	country: "France",
	address: "Paris, France — registered address to be confirmed",
	email: "contact@brenqai.com",
	phone: "+33 1 00 00 00 00",
	phoneHref: "tel:+33100000000",
	supportHours: "Monday–Friday, 09:00–18:00 (Paris time)",
	platformName: "BRENQ AI",
	platformUrl: "https://brenqai.com",
} as const;

// Rate derived from the agreed packages (€20 = 2,000 and €100 = 10,000).
export const TOKENS_PER_EUR = 100;
