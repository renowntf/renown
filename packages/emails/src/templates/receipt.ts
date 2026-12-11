import {
	bars,
	button,
	dollars,
	GAME_GOLD,
	hero,
	type LedgerRow,
	type LedgerTotal,
	ledger,
	link,
	num,
	para,
	parts,
	plural,
	QUALITY_COLOURS,
	QUALITY_LABELS,
	recipient,
	sheet,
} from "../kit";
import { shell } from "../layout";
import type { EmailContext, ItemQuality, RenderedEmail } from "../types";

/**
 * Anything made of TF2 assets (hats, paints, tokens, spells, crates) is
 * priced in Australium bars, never dollars.
 */
export interface ReceiptItemLine {
	kind: "item";
	name: string;
	quality: ItemQuality;
	quantity?: number;
	/** Price for the line in Australium bars. */
	bars: number;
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
	/** Australium bars left after the order. */
	barsLeft?: number | null;
	/** Where the items now live. Defaults to /loadout. */
	lockerPath?: string;
}

/** A Mann Co. receipt. Bars for items, dollars only for passes. */
export function receipt(data: ReceiptData, ctx: EmailContext): RenderedEmail {
	const name = recipient(ctx);
	const items = data.lines.filter(
		(l): l is ReceiptItemLine => l.kind === "item"
	);
	const passes = data.lines.filter(
		(l): l is ReceiptPassLine => l.kind === "pass"
	);
	const barsTotal = items.reduce((sum, l) => sum + l.bars, 0);
	const usdTotal = passes.reduce((sum, l) => sum + l.usdCents, 0);

	const rows: LedgerRow[] = data.lines.map((line) => {
		const qty = (line.quantity ?? 1) > 1 ? `${num(line.quantity ?? 1)} x ` : "";
		if (line.kind === "pass") {
			return {
				detail: line.detail ?? "Pass",
				main: { color: GAME_GOLD, t: `${qty}${line.name}` },
				value: dollars(line.usdCents),
			};
		}
		const named = line.quality !== "unique" && line.quality !== "normal";
		const quality = QUALITY_LABELS[line.quality];
		return {
			detail: line.detail ? `${quality}, ${line.detail}` : quality,
			main: {
				color: QUALITY_COLOURS[line.quality],
				t: `${qty}${named ? `${quality} ` : ""}${line.name}`,
			},
			value: plural(Math.max(0, Math.floor(line.bars)), "bar"),
		};
	});
	const totals = [
		items.length > 0
			? {
					label: "Total in Australium bars",
					value: num(Math.max(0, Math.floor(barsTotal))),
				}
			: null,
		passes.length > 0
			? { label: "Total charged", value: dollars(usdTotal) }
			: null,
	].filter((t): t is LedgerTotal => t !== null);

	const notes: string[] = [];
	if (passes.length > 0 && data.paidWith) {
		notes.push(`Paid with ${data.paidWith}.`);
	}
	if (data.renewal) {
		notes.push(data.renewal);
	}
	if (items.length > 0 && data.barsLeft != null) {
		notes.push(`You have ${bars(data.barsLeft)} left in your wallet.`);
	}

	const body = parts([
		hero({
			kicker: "Mann Co. receipt",
			sub: `Thanks, ${name}. Your order is paid, packed and already in your locker. Mann Co. does not do delivery delays.`,
			title: "It's in your locker",
		}),
		sheet(
			parts([
				ledger(rows, "dark", { totals }),
				notes.length > 0 ? para(notes.join(" "), "dark", { size: 14 }) : null,
			]),
			{ fileNo: data.purchasedAt, form: `Order ${data.orderId}`, stamp: "Paid" }
		),
		button("Open my locker", link(ctx, data.lockerPath ?? "/loadout"), "dark", {
			variant: "red",
		}),
		para(
			"Items made of TF2 parts are paid in Australium bars, and only ever in bars. Nothing you buy here changes how a gun shoots.",
			"dark",
			{ muted: true, size: 13 }
		),
		para(
			"Something off with this order? Keep this receipt and contact us through the site with the order number.",
			"dark",
			{ muted: true, size: 13 }
		),
	]);

	const first = data.lines[0];
	const subjectWhat =
		data.lines.length === 1 && first
			? first.name
			: `${data.lines.length} items`;
	const summary = [
		items.length > 0 ? bars(barsTotal) : "",
		passes.length > 0 ? dollars(usdTotal) : "",
	]
		.filter(Boolean)
		.join(" and ");

	return shell(
		{
			body,
			preheader: `Order ${data.orderId}: ${summary}. It is in your locker now.`,
			reason:
				"You got this because you placed an order in the Mann Co. Catalog on Renown. Receipts are sent for every order.",
			subject: `Your Mann Co. receipt: ${subjectWhat}`,
			tag: "Receipt",
		},
		ctx
	);
}
