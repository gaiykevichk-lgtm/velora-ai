import type { Metadata } from "next";
import "./globals.css";
import "./landing.css";
import "./studio.css";
import "./editorial.css";
import "./reference.css";
import "./creative.css";

export const metadata: Metadata = {
	title: "BRENQ AI — Automated AI Video & Image Generation",
	description:
		"Automated AI video and image generation by BRENQ AI. Prepaid EUR tokens, no monthly subscription.",
};

export default function RootLayout({
	children,
}: Readonly<{ children: React.ReactNode }>) {
	return (
		<html lang="en">
			<body className="bg-[#0c0818] text-white min-h-screen">{children}</body>
		</html>
	);
}
