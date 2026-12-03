import {
	button,
	C,
	dollars,
	esc,
	FONT_BODY,
	FONT_HEAD,
	hero,
	inset,
	link,
	metal,
	num,
	para,
	parts,
	QUALITY_COLOURS,
	QUALITY_LABELS,
	raw,
	recipient,
	sheet,
} from "../kit";
import { shell } from "../layout";
import type { EmailContext, ItemQuality, RenderedEmail } from "../types";

/**
 * Anything made of TF2 assets (hats, paints, tokens, spells, crates) is
 * priced in metal, never dollars.
 */
export interface ReceiptItemLine {
	kind: "item";
	name: string;
	quality: ItemQuality;
	quantity?: number;
	/** Price for the line in scrap: 9 scrap is 1 refined. */
	metalScrap: number;
	/** A short line under the name: "Cosmetic, all classes". */
	detail?: string;
}

/** Only a pass or a subscription is priced in dollars. */
export interface ReceiptPassLine {
	kind: "pass";
	name: string;
	quantity?: number;
	/** Price for the line in US cents. */
	usdCents: number;
	/** "Season 12", "Monthly". */
	detail?: string;
}

export type ReceiptLine = ReceiptItemLine | ReceiptPassLine;

export interface ReceiptData {
	orderId: string;
	/** When, as display text: "29 November 2026, 18:04 UTC". */
	purchasedAt: string;
	lines: readonly ReceiptLine[];
	/** For dollar lines: "Visa ending 4242, via Polar". */
	paidWith?: string | null;
	/** For subscriptions: "Renews 29 December 2026. Cancel any time." */
	renewal?: string | null;
	/** Metal left after the order, in scrap. */
	metalBalanceScrap?: number | null;
	/** Where the items now live. Defaults to /loadout. */
	lockerPath?: string;
}

function lineTotal(line: ReceiptLine): string {
	return line.kind === "item" ? metal(line.metalScrap) : dollars(line.usdCents);
}

/** A Mann Co. receipt. Metal for items, dollars only for passes. */
export function receipt(data: ReceiptData, ctx: EmailContext): RenderedEmail {
	const name = recipient(ctx);
	const items = data.lines.filter(
		(l): l is ReceiptItemLine => l.kind === "item"
	);
	const passes = data.lines.filter(
		(l): l is ReceiptPassLine => l.kind === "pass"
	);
	const metalTotal = items.reduce((sum, l) => sum + l.metalScrap, 0);
	const usdTotal = passes.reduce((sum, l) => sum + l.usdCents, 0);

	const cell = `font-family:${FONT_BODY};font-size:14px;line-height:19px;border-bottom:1px solid ${C.panelEdge}`;
	const rowsHtml = data.lines
		.map((line) => {
			const qty =
				(line.quantity ?? 1) > 1 ? `${num(line.quantity ?? 1)} x ` : "";
			const colour =
				line.kind === "item" ? QUALITY_COLOURS[line.quality] : C.gold;
			const prefix =
				line.kind === "item" &&
				line.quality !== "unique" &&
				line.quality !== "normal"
					? `${QUALITY_LABELS[line.quality]} `
					: "";
			const detail = line.detail ?? (line.kind === "pass" ? "Pass" : "");
			return `<tr><td valign="top" style="${cell};padding:10px 8px 10px 0"><span style="color:${colour};font-weight:bold">${esc(qty)}${esc(prefix)}${esc(line.name)}</span>${detail ? `<br><span style="font-size:12px;color:${C.muted}">${esc(detail)}</span>` : ""}</td><td align="right" valign="top" class="h" style="${cell};padding:10px 0;font-family:${FONT_HEAD};font-size:18px;line-height:20px;font-weight:bold;color:${C.plateHi};white-space:nowrap">${esc(lineTotal(line))}</td></tr>`;
		})
		.join("");

	const totalRow = (labelText: string, value: string) =>
		`<tr><td style="padding:10px 8px 4px 0;font-family:${FONT_BODY};font-size:11px;line-height:16px;font-weight:bold;letter-spacing:2px;text-transform:uppercase;color:${C.orange}">${esc(labelText)}</td><td align="right" class="h" style="padding:10px 0 4px 0;font-family:${FONT_HEAD};font-size:22px;line-height:24px;font-weight:bold;color:${C.plateHi};white-space:nowrap">${esc(value)}</td></tr>`;

	const table = `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td style="padding:0 0 6px 0;font-family:${FONT_BODY};font-size:10px;line-height:14px;font-weight:bold;letter-spacing:2px;text-transform:uppercase;color:${C.muted}">Item</td><td align="right" style="padding:0 0 6px 0;font-family:${FONT_BODY};font-size:10px;line-height:14px;font-weight:bold;letter-spacing:2px;text-transform:uppercase;color:${C.muted}">Price</td></tr>${rowsHtml}${items.length > 0 ? totalRow("Total in metal", metal(metalTotal)) : ""}${passes.length > 0 ? totalRow("Total charged", dollars(usdTotal)) : ""}</table>`;

	const tableText = [
		...data.lines.map((l) => {
			const qty = (l.quantity ?? 1) > 1 ? `${l.quantity} x ` : "";
			const q =
				l.kind === "item" ? ` [${QUALITY_LABELS[l.quality]}]` : " [Pass]";
			return `${qty}${l.name}${q}: ${lineTotal(l)}`;
		}),
		items.length > 0 ? `Total in metal: ${metal(metalTotal)}` : "",
		passes.length > 0 ? `Total charged: ${dollars(usdTotal)}` : "",
	]
		.filter(Boolean)
		.join("\n");

	const notes: string[] = [];
	if (passes.length > 0 && data.paidWith)
		notes.push(`Paid with ${data.paidWith}.`);
	if (data.renewal) notes.push(data.renewal);
	if (items.length > 0 && data.metalBalanceScrap != null)
		notes.push(
			`Metal left in your backpack: ${metal(data.metalBalanceScrap)}.`
		);

	const body = parts([
		hero({
			kicker: "Mann Co. receipt",
			sub: `Thank you for your custom, ${name}. Mann Co. has packed your order and it is already in your locker.`,
			title: "Order delivered",
		}),
		sheet(
			parts([
				raw(
					`<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td style="font-family:${FONT_BODY};font-size:12px;line-height:18px;color:${C.inkMuted}">Order<br><strong style="color:${C.ink}">${esc(data.orderId)}</strong></td><td align="right" style="font-family:${FONT_BODY};font-size:12px;line-height:18px;color:${C.inkMuted}">Date<br><strong style="color:${C.ink}">${esc(data.purchasedAt)}</strong></td></tr></table>`,
					`Order: ${data.orderId}\nDate: ${data.purchasedAt}`,
					"paper"
				),
				inset(raw(table, tableText, "inset", { bottom: 12 })),
				notes.length > 0 ? para(notes.join(" "), "paper", { size: 13 }) : null,
				para(
					"Items made of TF2 parts are paid in metal and only ever in metal. Nothing here changes how a gun shoots.",
					"paper",
					{ muted: true, size: 12 }
				),
			]),
			{
				fileNo: `No. ${data.orderId}`,
				form: "Mann Co. Supply Office",
				stamp: "Paid",
			}
		),
		button("Open my locker", link(ctx, data.lockerPath ?? "/loadout"), "dark", {
			top: 8,
		}),
		para(
			"Something wrong with this order? Keep this receipt and get in touch through the site, quoting the order number.",
			"dark",
			{ muted: true, size: 12 }
		),
	]);

	const first = data.lines[0];
	const subjectWhat =
		data.lines.length === 1 && first
			? first.name
			: `${data.lines.length} items`;
	const totals = [
		items.length > 0 ? metal(metalTotal) : "",
		passes.length > 0 ? dollars(usdTotal) : "",
	]
		.filter(Boolean)
		.join(" and ");

	return shell(
		{
			body,
			preheader: `Order ${data.orderId}: ${totals}. It is in your locker now.`,
			reason:
				"You got this because you placed an order in the Mann Co. Catalog on Renown. Receipts are sent for every order.",
			subject: `Your Mann Co. receipt: ${subjectWhat}`,
			tag: "Receipt",
		},
		ctx
	);
}
