import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { PDFDocument, PDFName, PDFString, rgb } from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";
import { COMPANY } from "./company.ts";

// Original approved PDF artwork, with only its variable text removed.
export const INVOICE_SELLER = Object.freeze({
	legalName: COMPANY.name,
	registration: COMPANY.registration,
	vatId: COMPANY.vatId,
	address: COMPANY.address,
	email: COMPANY.email,
	phone: COMPANY.phone,
});

export async function invoicePdf(data) {
	const doc = await PDFDocument.load(
		await readFile(join(process.cwd(), "assets/invoices/template.pdf")),
	);
	doc.registerFontkit(fontkit);
	const font = await doc.embedFont(
		await readFile(join(process.cwd(), "assets/invoices/body.ttf")),
		{ subset: true },
	);
	const page = doc.getPages()[0],
		height = page.getHeight();
	const ink = rgb(0.098, 0.063, 0.188);
	function text(value, x, top, size = 10, max = 240, right = false) {
		const s = String(value || "").replace(/[\r\n\t]/g, " ");
		const actual = Math.min(
			size,
			max / Math.max(font.widthOfTextAtSize(s, 1), 1),
		);
		page.drawText(s, {
			x: right ? x - font.widthOfTextAtSize(s, actual) : x,
			y: height - top - actual,
			font,
			size: actual,
			color: ink,
		});
	}
	// Keep the approved artwork's layout. The old fixed text is removed
	// inside its own clip below, then the complete current number is drawn.
	const number = `No. ${data.number}`;
	const seller = { ...INVOICE_SELLER, ...(data.seller ?? {}) };
	// Clear the template identity and move the mini logo fully under the
	// white reset, so no former mark is visible beside BRENQ.
	page.drawRectangle({ x: 35, y: height - 69, width: 125, height: 33, color: rgb(1, 1, 1) });
	// The original artwork visibly contained the former company's identity.
	// Cover only the seller block and wordmark; retain the rules, table,
	// panels, amount block, typography and footer layout.
	page.drawRectangle({ x: 30, y: height - 166, width: 552, height: 162, color: rgb(1, 1, 1) });
	text(seller.legalName, 42, 76, 11, 330);
	text(seller.address, 42, 92, 9, 400);
	text(`Registration: ${seller.registration}`, 42, 107, 9, 400);
	text(`VAT ID: ${seller.vatId}`, 42, 122, 9, 400);
	text(`${seller.phone} · ${seller.email}`, 42, 137, 9, 470);
	text("BRENQ", 61, 39, 22, 105);
	// Replace the wordmark and legal footer as well as the seller block.
	page.drawRectangle({ x: 175, y: 0, width: 249, height: 67, color: rgb(1, 1, 1) });
	// Retire only the old text artwork; mask and live type remain on top.
	page.drawRectangle({ x: 18, y: height - 183, width: 17, height: 183, color: rgb(1, 1, 1) });
	page.drawRectangle({ x: 565, y: height - 183, width: 17, height: 183, color: rgb(1, 1, 1) });
	page.drawRectangle({ x: 565, y: height - 211, width: 17, height: 12, color: rgb(1, 1, 1) });
	if (data.paid) {
		const footer = `${Number(data.tokens).toLocaleString("en-US")} tokens were credited to your balance. Thank you!`;
		text(footer, 298 - font.widthOfTextAtSize(footer, 10) / 2, 790, 10, 510);
	}
	const legalFooter = `${seller.legalName} · ${seller.registration} · VAT ID: ${seller.vatId}`;
	text(legalFooter, 298 - font.widthOfTextAtSize(legalFooter, 8) / 2, 803, 8, 510);
	page.drawRectangle({ x: 420, y: height - 69, width: 96, height: 32, color: rgb(1, 1, 1) });
	text("Invoice", 457, 40, 21, 100);
	text(`Seller: ${seller.legalName}`, 42, 453, 8, 510);
	text(seller.address, 42, 466, 8, 510);
	text(`Registration: ${seller.registration}`, 42, 479, 8, 510);
	text(`VAT ID: ${seller.vatId}`, 42, 492, 8, 510);
	text(number, 553, 70, 10, 240, true);
	text(`Issued ${data.date}`, 553, 88, 10, 220, true);
	text(
		data.paid ? "PAID" : String(data.status || "Pending").toUpperCase(),
		539,
		114,
		8,
		65,
		true,
	);
	text(data.buyerName || data.email, 58.5, 232, 11, 225);
	text(data.email, 58.5, 251, 9, 225);
	text(data.method, 323.25, 232, 11, 220);
	// References wrap within the approved payment-method panel.
	const ref = String(data.reference || "Awaiting payment");
	const chunks = ref.match(/.{1,45}/g) || [""];
	chunks
		.slice(0, 2)
		.forEach((line, i) =>
			text(`${i ? "" : "Ref: "}${line}`, 323.25, 251 + i * 10, 8, 225),
		);
	text(
		`${Number(data.tokens).toLocaleString("en-US")} tokens${data.paid ? " credited to your balance" : ""}`,
		42,
		360,
		9,
		300,
	);
	text(`€${Number(data.amount).toFixed(2)}`, 553, 342, 12, 180, true);
	if (data.currency && data.currency !== "EUR")
		text(`Transfer ${Number(data.amount).toFixed(2)} ${data.currency}`, 323.25, 331, 8, 210);
	text(data.paid ? "Total paid" : "Total due", 390, 419, 10, 100);
	text(
		`${data.currency && data.currency !== "EUR" ? `${Number(data.paid ? data.totalPaid : data.amount).toFixed(2)} ${data.currency}` : `€${Number(data.paid ? data.totalPaid : data.amount).toFixed(2)}`}`,
		553,
		415,
		18,
		155,
		true,
	);
	doc.setTitle(`BRENQ AI Invoice ${data.number}`);
	doc.setAuthor("BRENQ");
	doc.setSubject("BRENQ AI token purchase invoice");
	const info = doc.context.lookup(doc.context.trailerInfo.Info);
	if (info?.set) {
		for (const key of ["Title", "Author", "Subject", "Keywords", "Creator", "Producer"]) {
			if (info.has(PDFName.of(key))) info.set(PDFName.of(key), PDFString.of(""));
		}
		info.set(PDFName.of("Title"), PDFString.of(`BRENQ AI Invoice ${data.number}`));
		info.set(PDFName.of("Author"), PDFString.of("BRENQ"));
		info.set(PDFName.of("Subject"), PDFString.of("BRENQ AI token purchase invoice"));
		info.set(PDFName.of("Creator"), PDFString.of("BRENQ AI"));
		doc.context.assign(doc.context.trailerInfo.Info, info);
	}
	for (const ref of page.node.normalizedEntries().Annots?.array ?? []) {
		const annotation = doc.context.lookup(ref);
		const contents = annotation?.get?.(PDFName.of("Contents"));
		if (contents?.toString?.().includes("Velora")) annotation.set(PDFName.of("Contents"), PDFString.of("BRENQ AI Invoice"));
	}
	for (const [ref, object] of doc.context.indirectObjects.entries()) {
		if (object?.contents?.length && object.contents.length > 10000) {
			// Remove only the fixed Number value typeset directly into the
			// artwork, inside its text clipping mask. All vector and font
			// resources remain intact; the full dynamic number is drawn above.
			const source = Buffer.from(object.contents).toString("latin1");
			const retired = source.replace(/\bBT\b[\s\S]*?\bET/g, "");
			const contents = Buffer.from(retired, "latin1");
			object.contents = contents;
			// Raw streams do not refresh their Length dictionary entry when
			// contents changes. Replace the stream so readers see the new length.
			doc.context.assign(ref, doc.context.stream(contents));
		}
	}
	return Buffer.from(await doc.save());
}
