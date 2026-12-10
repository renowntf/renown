import {
	asset,
	bullets,
	button,
	C,
	esc,
	FONT_HEAD,
	hero,
	inset,
	label,
	link,
	num,
	ordinal,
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

	const recapSheet = r
		? sheet(
				parts([
					inset(
						stats(
							[
								{
									color: C.gold,
									label: "Final level",
									value: num(r.finalLevel),
								},
								{ color: C.gold, label: "XP earned", value: num(r.xpEarned) },
								{ label: "Coins struck", value: num(r.coinsEarned) },
							],
							"inset",
							{ bottom: 6 }
						)
					),
					stats(
						[
							{ label: "Missions cleared", value: num(r.missionsCleared) },
							{ label: "Robots destroyed", value: num(r.robotsDestroyed) },
							{
								label: "Best finish",
								note: r.bestPlace ? r.bestPlace.boardName : undefined,
								value: r.bestPlace ? ordinal(r.bestPlace.place) : "None",
							},
						],
						"paper"
					),
					r.titles && r.titles.length > 0
						? para(
								[
									"Titles earned: ",
									...r.titles.flatMap((t, i) => [i > 0 ? ", " : "", { b: t }]),
								],
								"paper"
							)
						: null,
					para(
						"Your level resets with the new season. Your coins, medals, titles and records do not: they are yours for good.",
						"paper",
						{ muted: true, size: 13 }
					),
					records
						? button("See my season record", records, "paper", {
								bottom: 8,
								variant: "red",
							})
						: null,
				]),
				{
					fileNo: `${data.endedSeason}, final`,
					form: "End of season report",
					stamp: "Closed",
				}
			)
		: null;

	const mapImg = n.featuredMapId
		? raw(
				`<img src="${esc(asset(ctx, `/assets/maps/${encodeURIComponent(n.featuredMapId)}.png`))}" width="536" alt="${esc(n.featuredMapName ? `${n.featuredMapName}, featured in ${n.name}` : `Featured map in ${n.name}`)}" style="display:block;width:100%;max-width:536px;height:auto;border:1px solid ${C.panelEdge}">`,
				"",
				"dark",
				{ bottom: 16 }
			)
		: null;

	const body = parts([
		hero({
			kicker: `${data.endedSeason} is over`,
			sub: r
				? `${data.endedSeason} is in the books, ${name}. Here is how you finished, and what is coming next.`
				: `${data.endedSeason} is in the books, ${name}, and ${n.name} is on its way.`,
			title: r ? "Season recap" : `${n.name} is coming`,
		}),
		recapSheet,
		label(`${n.name}, ${n.startsOn} to ${n.endsOn}`, "dark", {
			top: r ? 14 : 0,
		}),
		raw(
			`<div class="h" style="font-family:${FONT_HEAD};font-size:30px;line-height:32px;font-weight:bold;text-transform:uppercase;color:${C.plateHi}">${esc(`${n.name} starts ${n.startsOn}`)}</div>`,
			`${n.name.toUpperCase()} STARTS ${n.startsOn.toUpperCase()}`,
			"dark",
			{ bottom: 10 }
		),
		para(n.headline, "dark"),
		mapImg,
		n.changes.length > 0 ? plate("What is new", "dark") : null,
		n.changes.length > 0
			? bullets(
					n.changes.map((c) => c),
					"dark"
				)
			: null,
		button(`See ${n.name}`, seasonUrl, "dark", { top: 4, variant: "red" }),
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
