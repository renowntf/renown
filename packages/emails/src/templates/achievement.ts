import {
	button,
	COIN_COLOURS,
	COIN_LABELS,
	GAME_GOLD,
	hero,
	type Inline,
	ledger,
	num,
	para,
	parts,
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

/** The award's name, in its metal's colour; gold for titles. */
function awardName(a: EarnedAward): Inline {
	if (a.kind === "coin" && a.tier) {
		return { color: COIN_COLOURS[a.tier], t: a.name };
	}
	if (a.kind === "title") {
		return { color: GAME_GOLD, t: a.name };
	}
	return { b: a.name };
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

	const body = parts([
		hero({
			kicker: single ? kindLabel(first) : "Honours digest",
			sub: single
				? `Nice work, ${name}. It's on your record now, and on your profile for anyone who checks.`
				: `Busy stretch, ${name}. Here's everything that went on your record since the last report.`,
			title,
		}),
		sheet(
			parts([
				ledger(
					awards.map((a) => ({
						detail: `${kindLabel(a)}. ${a.description}`,
						main: awardName(a),
						value: a.xp
							? { color: GAME_GOLD, t: `+${num(a.xp)} XP` }
							: undefined,
					})),
					"dark"
				),
				totalXp > 0 && awards.length > 1
					? para(
							[
								"All together: ",
								{ b: `${num(totalXp)} XP` },
								" towards your season level.",
							],
							"dark"
						)
					: null,
				data.coinsOnRecord
					? para(
							`Coins on record: ${num(data.coinsOnRecord.have)} of ${num(data.coinsOnRecord.total)}. The rest are still out there.`,
							"dark",
							{ muted: true, size: 13 }
						)
					: null,
			]),
			{ form: "Service record", stamp: "Awarded" }
		),
		records
			? button("See my record", records, "dark", { top: 4, variant: "red" })
			: null,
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
