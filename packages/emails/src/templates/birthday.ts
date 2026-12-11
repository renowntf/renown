import {
	button,
	hero,
	ledger,
	link,
	ordinal,
	para,
	parts,
	QUALITY_COLOURS,
	recipient,
	sheet,
} from "../kit";
import { shell } from "../layout";
import type { EmailContext, ItemQuality, RenderedEmail } from "../types";

/** The Items page's Gifts tab, where a birthday crate is opened. */
export const BIRTHDAY_OPEN_PATH = "/items#gifts";

export interface BirthdayGift {
	label: string;
	quality: ItemQuality;
	/** What it is or does, one line. */
	what: string;
}

export interface BirthdayData {
	/** Which birthday with Renown this is, from 1. */
	nth: number;
	/** What is in the crate: birthdayGifts(nth) from @renown/game-data. */
	gifts: readonly BirthdayGift[];
	/** Where the crate is opened, a site path. Defaults to the Gifts tab. */
	openPath?: string;
	/** Days the crate waits before it closes, if any. */
	crateDays?: number | null;
}

export function birthday(data: BirthdayData, ctx: EmailContext): RenderedEmail {
	const name = recipient(ctx);
	const nth = Math.max(1, Math.floor(data.nth));
	const body = parts([
		hero({
			kicker: `Your ${ordinal(nth)} birthday with Renown`,
			sub: `Happy birthday, ${name}. Cake does not survive the post, so we packed you a crate instead.`,
			title: "A crate with your name on it",
		}),
		sheet(
			parts([
				ledger(
					data.gifts.map((g) => ({
						detail: g.what,
						main: { color: QUALITY_COLOURS[g.quality], t: g.label },
					})),
					"dark"
				),
				para(
					"Your friends can each send you a slice of cake this week, and every slice pays XP. Eight slices make a whole cake. Nothing in the crate touches combat.",
					"dark"
				),
				data.crateDays
					? para(
							`The crate waits ${data.crateDays} days. Open it when you like; the XP boost starts the moment you do.`,
							"dark",
							{ muted: true, size: 13 }
						)
					: null,
			]),
			{ form: "Inside the crate", stamp: "Fragile" }
		),
		button(
			"Open my crate",
			link(ctx, data.openPath ?? BIRTHDAY_OPEN_PATH),
			"dark",
			{ top: 4, variant: "red" }
		),
	]);

	return shell(
		{
			body,
			preheader:
				"Happy birthday from Renown. Your gift crate is ready to open.",
			reason:
				"You got this because you told Renown your birthday (month and day only) and you allow birthday emails.",
			subject: `Happy birthday, ${name}. Your gift crate is ready`,
			tag: "Birthday",
		},
		ctx
	);
}
