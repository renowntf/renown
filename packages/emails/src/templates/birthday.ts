import {
	button,
	C,
	esc,
	FONT_BODY,
	hero,
	inset,
	link,
	ordinal,
	para,
	parts,
	QUALITY_COLOURS,
	raw,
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
	const rows = data.gifts
		.map(
			(g) =>
				`<tr><td style="padding:8px 0 9px 0;border-bottom:1px solid ${C.panelEdge};font-family:${FONT_BODY};font-size:14px;line-height:20px"><span style="color:${QUALITY_COLOURS[g.quality]};font-weight:bold">${esc(g.label)}</span><br><span style="font-size:12px;line-height:17px;color:${C.muted}">${esc(g.what)}</span></td></tr>`
		)
		.join("");
	const giftsText = data.gifts.map((g) => `- ${g.label}: ${g.what}`).join("\n");

	const body = parts([
		hero({
			kicker: `Your ${ordinal(nth)} birthday with Renown`,
			sub: `Happy birthday, ${name}. The Administrator does not do cake, but she did sign off on a crate. It is waiting for you.`,
			title: "A gift crate has your name on it",
		}),
		sheet(
			parts([
				para("Inside the crate:", "paper", { bottom: 8 }),
				inset(
					raw(
						`<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${rows}</table>`,
						giftsText,
						"inset",
						{ bottom: 12 }
					)
				),
				para(
					"Your friends can each send you a slice of cake this week, and every slice pays XP. Eight slices make a whole cake. Nothing in the crate touches combat.",
					"paper",
					{ size: 13 }
				),
				data.crateDays
					? para(
							`The crate waits ${data.crateDays} days. Open it whenever you are ready; the XP boost starts the moment you do.`,
							"paper",
							{ muted: true, size: 12 }
						)
					: null,
			]),
			{ form: "Mann Co. gift dispatch", stamp: "Fragile" }
		),
		button(
			"Open my crate",
			link(ctx, data.openPath ?? BIRTHDAY_OPEN_PATH),
			"dark",
			{
				top: 8,
				variant: "red",
			}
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
