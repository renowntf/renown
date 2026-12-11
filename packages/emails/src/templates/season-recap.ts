import {
	asset,
	bullets,
	button,
	C,
	esc,
	FONT_HEAD,
	GAME_GOLD,
	hero,
	label,
	link,
	num,
	ordinal,
	type Part,
	para,
	parts,
	plate,
	raw,
	recipient,
	sheet,
	stats,
} from "../kit";
import { shell } from "../layout";
import { type RecordsPageData, recordsPageUrl } from "../records-page";
import type { EmailContext, RenderedEmail } from "../types";

export interface SeasonRecapStats {
	/** Best finish on any board this season. */
	bestPlace?: { place: number; boardName: string } | null;
	coinsEarned: number;
	finalLevel: number;
	missionsCleared: number;
	robotsDestroyed: number;
	/** Titles earned this season, by name. */
	titles?: readonly string[];
	xpEarned: number;
}

export interface NextSeasonInfo {
	/** What is new, one line each. */
	changes: readonly string[];
	/** "31 December". */
	endsOn: string;
	/** A map to show: "mvm_rottenburg". */
	featuredMapId?: string | null;
	featuredMapName?: string | null;
	/** One or two sentences: the big change. */
	headline: string;
	/** "Season 12". */
	name: string;
	/** Site path for the season page. Defaults to /contracts. */
	path?: string | null;
	/** "1 December". */
	startsOn: string;
}

export interface SeasonRecapData
	extends Pick<RecordsPageData, "recordsPageOpen"> {
	/** The season that just ended: "Season 11". */
	endedSeason: string;
	next: NextSeasonInfo;
	/** Their season, or null to send the announcement alone. */
	recap?: SeasonRecapStats | null;
	/** For the records link. */
	steamId?: string | null;
}

/** Their finished season: the numbers, titles and the records link. */
function recapBlock(
	r: SeasonRecapStats,
	endedSeason: string,
	records: string | null
): Part {
	return sheet(
		parts([
			stats(
				[
					{
						color: GAME_GOLD,
						label: "Final level",
						value: num(r.finalLevel),
					},
					{ color: GAME_GOLD, label: "XP earned", value: num(r.xpEarned) },
					{ label: "Coins struck", value: num(r.coinsEarned) },
					{ label: "Missions cleared", value: num(r.missionsCleared) },
					{ label: "Robots destroyed", value: num(r.robotsDestroyed) },
					{
						label: "Best finish",
						note: r.bestPlace ? r.bestPlace.boardName : undefined,
						value: r.bestPlace ? ordinal(r.bestPlace.place) : "None",
					},
				],
				"dark"
			),
			r.titles && r.titles.length > 0
				? para(
						[
							"Titles earned: ",
							...r.titles.flatMap((t, i) => [i > 0 ? ", " : "", { b: t }]),
						],
						"dark"
					)
				: null,
			para(
				"Your level resets with the new season. Coins, medals, titles and records stay: they are yours for good.",
				"dark",
				{ muted: true, size: 13 }
			),
			records ? button("See my season record", records, "dark") : null,
		]),
		{ fileNo: "Final", form: endedSeason, stamp: "Closed" }
	);
}

/** The end of one season and the start of the next. */
export function seasonRecap(
	data: SeasonRecapData,
	ctx: EmailContext
): RenderedEmail {
	const name = recipient(ctx);
	const r = data.recap;
	const n = data.next;
	const seasonUrl = link(ctx, n.path ?? "/contracts");
	const records = recordsPageUrl(ctx, data);

	const recapSheet = r ? recapBlock(r, data.endedSeason, records) : null;

	const mapImg = n.featuredMapId
		? raw(
				`<img src="${esc(asset(ctx, `/assets/maps/${encodeURIComponent(n.featuredMapId)}.png`))}" width="500" alt="${esc(n.featuredMapName ? `${n.featuredMapName}, featured in ${n.name}` : `Featured map in ${n.name}`)}" style="display:block;width:100%;max-width:500px;height:auto;border:0;border-radius:8px">`,
				"",
				"dark",
				{ bottom: 18 }
			)
		: null;

	const body = parts([
		hero({
			kicker: `${data.endedSeason} is over`,
			sub: r
				? `${data.endedSeason} is in the books, ${name}. Here's how you finished, and what's coming next.`
				: `${data.endedSeason} is in the books, ${name}, and ${n.name} is on its way.`,
			title: r ? "Your season, wrapped up" : `${n.name} is coming`,
		}),
		recapSheet,
		r ? plate("Next up", "dark", { top: 10 }) : null,
		label(`${n.startsOn} to ${n.endsOn}`, "dark", {
			bottom: 6,
			top: r ? 4 : 0,
		}),
		raw(
			`<div class="t-head" style="font-family:${FONT_HEAD};font-size:22px;line-height:28px;font-weight:bold;color:${C.head}">${esc(`${n.name} starts ${n.startsOn}`)}</div>`,
			`${n.name} starts ${n.startsOn}`,
			"dark",
			{ bottom: 10 }
		),
		para(n.headline, "dark"),
		mapImg,
		n.changes.length > 0 ? plate("What's new", "dark") : null,
		n.changes.length > 0 ? bullets([...n.changes], "dark") : null,
		button(`See ${n.name}`, seasonUrl, "dark", { top: 8, variant: "red" }),
	]);

	return shell(
		{
			body,
			preheader: r
				? `You finished ${data.endedSeason} at level ${num(r.finalLevel)}. ${n.name} starts ${n.startsOn}.`
				: `${n.name} starts ${n.startsOn}. ${n.headline}`,
			reason:
				"You got this because you signed up for season news on Renown. It comes once a season, when one ends and the next begins.",
			subject: r
				? `${data.endedSeason} recap: level ${num(r.finalLevel)}. ${n.name} starts ${n.startsOn}`
				: `${n.name} starts ${n.startsOn}`,
			tag: "New season",
		},
		ctx
	);
}
