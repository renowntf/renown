import {
	button,
	C,
	COIN_COLOURS,
	COIN_LABELS,
	esc,
	FONT_BODY,
	FONT_HEAD,
	hero,
	inset,
	num,
	para,
	parts,
	raw,
	recipient,
	sheet,
} from "../kit";
import { shell } from "../layout";
import { type RecordsPageData, recordsPageUrl } from "../records-page";
import type { CoinTier, EmailContext, RenderedEmail } from "../types";

export interface EarnedAward {
	/** One line: what it was for. */
	description: string;
	kind: "coin" | "medal" | "title";
	name: string;
	/** For coins: the metal it was struck in. */
	tier?: CoinTier | null;
	/** XP it paid. */
	xp?: number | null;
}

export interface AchievementData extends RecordsPageData {
	/** One award, or several for a digest. */
	awards: readonly EarnedAward[];
	/** Coins on record now, out of how many: 34 of 120. */
	coinsOnRecord?: { have: number; total: number } | null;
}

function kindLabel(a: EarnedAward): string {
	if (a.kind === "coin") {
		return a.tier ? `${COIN_LABELS[a.tier]} coin` : "Achievement coin";
	}
	if (a.kind === "medal") {
		return "Medal";
	}
	return "Title";
}

function colour(a: EarnedAward): string {
	if (a.kind === "coin" && a.tier) {
		return COIN_COLOURS[a.tier];
	}
	if (a.kind === "title") {
		return C.gold;
	}
	return C.plateHi;
}

/** A new coin, medal or title, or a digest of several. */
export function achievement(
	data: AchievementData,
	ctx: EmailContext
): RenderedEmail {
	const name = recipient(ctx);
	const awards = data.awards;
	const first = awards[0];
	const totalXp = awards.reduce((s, a) => s + (a.xp ?? 0), 0);
	const single = awards.length === 1 && first;
	const records = recordsPageUrl(ctx, data);

	let subject: string;
	let title: string;
	if (single && first.kind === "title") {
		subject = `New title earned: ${first.name}`;
		title = "New title earned";
	} else if (single && first.kind === "coin") {
		subject = `Coin struck: ${first.name}${first.tier ? ` in ${COIN_LABELS[first.tier]}` : ""}`;
		title = "A coin has been struck";
	} else if (single) {
		subject = `Medal earned: ${first.name}`;
		title = "Medal earned";
	} else {
		subject = `${awards.length} new honours on your record`;
		title = `${awards.length} new honours`;
	}

	const rows = awards
		.map(
			(a) =>
				`<tr><td valign="top" style="padding:9px 8px 10px 0;border-bottom:1px solid ${C.panelEdge}"><div style="font-family:${FONT_BODY};font-size:10px;line-height:14px;font-weight:bold;letter-spacing:2px;text-transform:uppercase;color:${C.orange}">${esc(kindLabel(a))}</div><div class="h" style="margin-top:2px;font-family:${FONT_HEAD};font-size:22px;line-height:24px;font-weight:bold;text-transform:uppercase;color:${colour(a)}">${esc(a.name)}</div><div style="margin-top:3px;font-family:${FONT_BODY};font-size:12px;line-height:17px;color:${C.muted}">${esc(a.description)}</div></td><td align="right" valign="top" class="h" style="padding:12px 0 10px 0;border-bottom:1px solid ${C.panelEdge};font-family:${FONT_HEAD};font-size:18px;line-height:20px;font-weight:bold;color:${C.gold};white-space:nowrap">${a.xp ? esc(`+${num(a.xp)} XP`) : ""}</td></tr>`
		)
		.join("");
	const rowsText = awards
		.map(
			(a) =>
				`- ${kindLabel(a)}: ${a.name}${a.xp ? ` (+${num(a.xp)} XP)` : ""}. ${a.description}`
		)
		.join("\n");

	const body = parts([
		hero({
			kicker: single ? kindLabel(first) : "Honours digest",
			sub: single
				? `Well done, ${name}. It is on your record, and on your profile for anyone who looks.`
				: `Busy stretch, ${name}. Here is everything that went on your record since the last report.`,
			title,
		}),
		sheet(
			parts([
				inset(
					raw(
						`<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${rows}</table>`,
						rowsText,
						"inset",
						{ bottom: 12 }
					)
				),
				totalXp > 0 && awards.length > 1
					? para(
							[
								"Paid in: ",
								{ b: `${num(totalXp)} XP` },
								" towards your season level.",
							],
							"paper"
						)
					: null,
				data.coinsOnRecord
					? para(
							`Coins on record: ${num(data.coinsOnRecord.have)} of ${num(data.coinsOnRecord.total)}.`,
							"paper",
							{ muted: true, size: 13 }
						)
					: null,
			]),
			{ form: "Service record entry", stamp: "Awarded" }
		),
		records ? button("See my record", records, "dark", { top: 8 }) : null,
	]);

	return shell(
		{
			body,
			preheader: single
				? `${first.name}: ${first.description}`
				: `${awards
						.map((a) => a.name)
						.slice(0, 3)
						.join(", ")}${awards.length > 3 ? " and more" : ""}.`,
			reason:
				"You got this because you allow achievement emails on Renown. Pick a weekly digest or none at all in your preferences.",
			subject,
			tag: "Service record",
		},
		ctx
	);
}
