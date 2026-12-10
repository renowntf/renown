import {
	asset,
	bar,
	bullets,
	button,
	C,
	CLASS_NAMES,
	COIN_COLOURS,
	COIN_LABELS,
	esc,
	FONT_BODY,
	FONT_HEAD,
	hero,
	inset,
	label,
	link,
	media,
	num,
	ordinal,
	type Part,
	para,
	parts,
	plate,
	plural,
	raw,
	recipient,
	runTime,
	type Stat,
	sheet,
	stats,
} from "../kit";
import { shell } from "../layout";
import { type RecordsPageData, recordsPageUrl } from "../records-page";
import type { EmailContext, RenderedEmail, TfClass } from "../types";
import type { EarnedAward } from "./achievement";

export interface MonthlyActivity {
	giantsDestroyed: number;
	hoursPlayed?: number | null;
	missionsCleared: number;
	missionsPlayed: number;
	robotsDestroyed: number;
	tanksDestroyed: number;
	wavesCleared: number;
}

export interface MonthlyXp {
	/** XP earned this month. */
	earned: number;
	levelEnd: number;
	/** Season level at the start and end of the month. */
	levelStart: number;
	/** Progress from levelEnd to the next level, 0 to 1. */
	progress?: number | null;
	/** "Season 11". */
	seasonName: string;
}

export interface MonthlyBestRun {
	/** "Mannworks, Advanced". */
	boardName?: string | null;
	/** "Advanced". */
	difficulty?: string | null;
	/** "mvm_mannworks": picks /assets/maps/<mapId>.png. */
	mapId?: string | null;
	/** Override the map picture, a site path. */
	mapImagePath?: string | null;
	mapName: string;
	missionName: string;
	/** Place on that mission's board, if ranked. */
	place?: number | null;
	/** Run time in seconds. */
	seconds: number;
}

export interface MonthlyMasteryGain {
	classId: TfClass;
	/** I to V. */
	numeral: string;
	/** Rank title: "Veteran". */
	rank: string;
}

export interface MonthlyPlacement {
	/** "Rottenburg speed run". */
	boardName: string;
	place: number;
	/** What put them there: "14:02" or "8,410 robots". */
	value: string;
}

export interface MonthlyGoal {
	current: number;
	/** "Giant Slayer, Silver". */
	label: string;
	/** "+500 XP and a Silver coin". */
	reward?: string | null;
	target: number;
	/** "giants", "contracts": the unit for current and target. */
	unit?: string | null;
}

export interface MonthlyNewSeason {
	/** "31 December". */
	endsOn?: string | null;
	/** One or two sentences on what is new. */
	headline?: string | null;
	/** "Season 12". */
	name: string;
	/** Site path for the season page. */
	path?: string | null;
	/** "1 December". */
	startsOn: string;
}

export interface MonthlyReportData extends RecordsPageData {
	activity: MonthlyActivity;
	/** Coins, medals and titles earned this month. */
	awards?: readonly EarnedAward[];
	bestRun?: MonthlyBestRun | null;
	/** Top 3 finishes on any board, if any. */
	leaderboards?: readonly MonthlyPlacement[];
	masteryGains?: readonly MonthlyMasteryGain[];
	/** "November 2026". */
	monthLabel: string;
	mostPlayedClass?: {
		classId: TfClass;
		share: number;
		hours?: number | null;
	} | null;
	newSeason?: MonthlyNewSeason | null;
	/** The closest achievement tiers and contracts. */
	nextGoals?: readonly MonthlyGoal[];
	/** For a quiet month: what changed while they were away. */
	whatsNew?: readonly string[];
	xp: MonthlyXp;
}

/** True when the month has nothing on file. */
export function isQuietMonth(
	data: Pick<MonthlyReportData, "activity">
): boolean {
	return data.activity.missionsPlayed <= 0;
}

const URL_SCHEME = /^https?:\/\//;

const PLACE_COLOURS = [
	COIN_COLOURS.australium,
	COIN_COLOURS.silver,
	COIN_COLOURS.bronze,
];

function goals(list: readonly MonthlyGoal[]): Part {
	const html = list
		.map((g) => {
			const frac = g.target > 0 ? g.current / g.target : 0;
			const unit = g.unit ? ` ${g.unit}` : "";
			return `<tr><td style="padding:0 0 14px 0"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td style="font-family:${FONT_BODY};font-size:14px;line-height:19px;font-weight:bold;color:${C.ink}">${esc(g.label)}</td><td align="right" style="font-family:${FONT_BODY};font-size:12px;line-height:19px;color:${C.inkMuted};white-space:nowrap">${esc(`${num(g.current)} / ${num(g.target)}${unit}`)}</td></tr></table><div style="height:5px;line-height:5px;font-size:1px">&nbsp;</div>${bar(frac, "paper", { height: 9 })}${g.reward ? `<div style="margin-top:5px;font-family:${FONT_BODY};font-size:12px;line-height:16px;color:${C.inkMuted}">${esc(g.reward)}</div>` : ""}</td></tr>`;
		})
		.join("");
	const text = list
		.map(
			(g) =>
				`- ${g.label}: ${num(g.current)} / ${num(g.target)}${g.unit ? ` ${g.unit}` : ""}${g.reward ? ` (${g.reward})` : ""}`
		)
		.join("\n");
	return raw(
		`<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${html}</table>`,
		text,
		"paper",
		{ bottom: 6 }
	);
}

function seasonBlock(season: MonthlyNewSeason, ctx: EmailContext): Part {
	const dates = season.endsOn
		? `${season.startsOn} to ${season.endsOn}`
		: `Starts ${season.startsOn}`;
	return parts([
		label(`${season.name}, ${dates}`, "dark", { top: 14 }),
		raw(
			`<div class="h" style="font-family:${FONT_HEAD};font-size:28px;line-height:30px;font-weight:bold;text-transform:uppercase;color:${C.plateHi}">A new season starts ${esc(season.startsOn)}</div>`,
			`A NEW SEASON STARTS ${season.startsOn.toUpperCase()}`,
			"dark",
			{ bottom: 10 }
		),
		para(
			season.headline ??
				"Seasons run one calendar month. Fresh contracts, a fresh level track and fresh leaderboards. Your coins, medals and titles stay yours.",
			"dark"
		),
		button(
			`See ${season.name}`,
			link(ctx, season.path ?? "/contracts"),
			"dark",
			{ variant: "red" }
		),
	]);
}

function awardsInset(awards: readonly EarnedAward[]): Part {
	const rows = awards
		.map((a) => {
			const kind =
				a.kind === "coin"
					? a.tier
						? `${COIN_LABELS[a.tier]} coin`
						: "Coin"
					: a.kind === "medal"
						? "Medal"
						: "Title";
			const colour =
				a.kind === "coin" && a.tier
					? COIN_COLOURS[a.tier]
					: a.kind === "title"
						? C.gold
						: C.plateHi;
			return `<tr><td valign="top" style="padding:7px 8px 7px 0;border-bottom:1px solid ${C.panelEdge};font-family:${FONT_BODY};font-size:14px;line-height:19px"><span style="color:${colour};font-weight:bold">${esc(a.name)}</span><br><span style="font-size:12px;line-height:17px;color:${C.muted}">${esc(a.description)}</span></td><td align="right" valign="top" style="padding:9px 0 7px 0;border-bottom:1px solid ${C.panelEdge};font-family:${FONT_BODY};font-size:10px;line-height:14px;font-weight:bold;letter-spacing:1px;text-transform:uppercase;color:${C.orange};white-space:nowrap">${esc(kind)}</td></tr>`;
		})
		.join("");
	const text = awards
		.map(
			(a) =>
				`- ${a.name} (${a.kind === "coin" && a.tier ? `${COIN_LABELS[a.tier]} coin` : a.kind}): ${a.description}`
		)
		.join("\n");
	return inset(
		raw(
			`<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${rows}</table>`,
			text,
			"inset",
			{ bottom: 10 }
		)
	);
}

function placements(list: readonly MonthlyPlacement[]): Part {
	const rows = list
		.map((p) => {
			const colour = PLACE_COLOURS[p.place - 1] ?? C.plateHi;
			return `<tr><td width="64" valign="middle" class="h" style="width:64px;padding:8px 0;border-bottom:1px solid ${C.panelEdge};font-family:${FONT_HEAD};font-size:26px;line-height:28px;font-weight:bold;text-transform:uppercase;color:${colour}">${esc(ordinal(p.place))}</td><td valign="middle" style="padding:8px 8px 8px 0;border-bottom:1px solid ${C.panelEdge};font-family:${FONT_BODY};font-size:14px;line-height:19px;color:${C.text}">${esc(p.boardName)}</td><td align="right" valign="middle" style="padding:8px 0;border-bottom:1px solid ${C.panelEdge};font-family:${FONT_BODY};font-size:13px;line-height:19px;font-weight:bold;color:${C.plateHi};white-space:nowrap">${esc(p.value)}</td></tr>`;
		})
		.join("");
	const text = list
		.map((p) => `- ${ordinal(p.place)}: ${p.boardName} (${p.value})`)
		.join("\n");
	return inset(
		raw(
			`<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${rows}</table>`,
			text,
			"inset",
			{ bottom: 10 }
		)
	);
}

function xpInset(xp: MonthlyXp): Part {
	const levels = xp.levelEnd - xp.levelStart;
	const progress = xp.progress ?? 0;
	const html = `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td valign="bottom"><div style="font-family:${FONT_BODY};font-size:10px;line-height:14px;font-weight:bold;letter-spacing:2px;text-transform:uppercase;color:${C.orange}">${esc(xp.seasonName)} XP this month</div><div class="h" style="font-family:${FONT_HEAD};font-size:40px;line-height:44px;font-weight:bold;color:${C.gold}">+${esc(num(xp.earned))}</div></td><td align="right" valign="bottom" style="padding-bottom:6px"><div style="font-family:${FONT_BODY};font-size:10px;line-height:14px;font-weight:bold;letter-spacing:2px;text-transform:uppercase;color:${C.orange}">Season level</div><div class="h" style="font-family:${FONT_HEAD};font-size:26px;line-height:28px;font-weight:bold;color:${C.plateHi}">${esc(num(xp.levelStart))} <span style="color:${C.muted};font-size:18px">to</span> <span style="color:${C.gold}">${esc(num(xp.levelEnd))}</span></div></td></tr></table><div style="height:10px;line-height:10px;font-size:1px">&nbsp;</div>${bar(progress, "inset", { height: 10 })}<div style="margin-top:6px;font-family:${FONT_BODY};font-size:12px;line-height:17px;color:${C.muted}">${esc(`${levels > 0 ? `${plural(levels, "level")} up this month. ` : ""}${Math.round(progress * 100)}% of the way to level ${num(xp.levelEnd + 1)}.`)}</div>`;
	const text = `${xp.seasonName} XP this month: +${num(xp.earned)}\nSeason level: ${num(xp.levelStart)} to ${num(xp.levelEnd)} (${Math.round(progress * 100)}% to level ${num(xp.levelEnd + 1)})`;
	return inset(raw(html, text, "inset", { bottom: 14 }));
}

/** The share block for the merc's records page, shown only while it is open. */
function recordsBlock(records: string): Part {
	return parts([
		plate("Your records", "paper"),
		para(
			"Every run, coin and placement this month is on your records page. Send it to the squad, or to the Soldier who says he carried you.",
			"paper",
			{ size: 13 }
		),
		button("Share my records", records, "paper", { bottom: 8, variant: "red" }),
		para({ href: records, t: records.replace(URL_SCHEME, "") }, "paper", {
			muted: true,
			size: 12,
		}),
	]);
}

function activeReport(data: MonthlyReportData, ctx: EmailContext): Part {
	const a = data.activity;
	const tiles: Stat[] = [
		{
			label: "Missions cleared",
			note: `of ${num(a.missionsPlayed)} played`,
			value: num(a.missionsCleared),
		},
		{ label: "Waves cleared", value: num(a.wavesCleared) },
		{ label: "Robots destroyed", value: num(a.robotsDestroyed) },
		{ label: "Giants downed", value: num(a.giantsDestroyed) },
		{ label: "Tanks destroyed", value: num(a.tanksDestroyed) },
	];
	if (a.hoursPlayed !== undefined && a.hoursPlayed !== null) {
		tiles.push({ label: "Hours on duty", value: num(a.hoursPlayed) });
	}

	const run = data.bestRun;
	let runPart: Part | null = null;
	if (run) {
		const where = [run.mapName, run.difficulty].filter(Boolean).join(", ");
		const placeLine = run.place
			? `${ordinal(run.place)} on the ${run.boardName ?? where} board`
			: null;
		const html = `<div style="font-family:${FONT_BODY};font-size:10px;line-height:14px;font-weight:bold;letter-spacing:2px;text-transform:uppercase;color:${C.red}">${esc(where)}</div><div class="h" style="margin-top:2px;font-family:${FONT_HEAD};font-size:24px;line-height:26px;font-weight:bold;text-transform:uppercase;color:${C.ink}">${esc(run.missionName)}</div><div class="h" style="margin-top:8px;font-family:${FONT_HEAD};font-size:34px;line-height:36px;font-weight:bold;color:${C.ink}">${esc(runTime(run.seconds))}</div>${placeLine ? `<div style="margin-top:4px;font-family:${FONT_BODY};font-size:13px;line-height:18px;font-weight:bold;color:${C.red}">${esc(placeLine)}</div>` : ""}`;
		const text = `${run.missionName} (${where}): ${runTime(run.seconds)}${placeLine ? `, ${placeLine}` : ""}`;
		const img =
			run.mapImagePath ??
			(run.mapId ? `/assets/maps/${encodeURIComponent(run.mapId)}.png` : null);
		runPart = img
			? media(
					{
						alt: `${run.mapName} map`,
						height: 124,
						src: asset(ctx, img),
						width: 220,
					},
					html,
					text,
					"paper"
				)
			: raw(html, text, "paper");
	}

	const cls = data.mostPlayedClass;
	const gains = data.masteryGains ?? [];
	let classPart: Part | null = null;
	if (cls || gains.length > 0) {
		const gainHtml = gains
			.map(
				(g) =>
					`<div style="margin-top:6px;font-family:${FONT_BODY};font-size:13px;line-height:18px;color:${C.ink}"><strong>${esc(`${CLASS_NAMES[g.classId]} ${g.rank}`)}</strong> <span style="color:${C.inkMuted}">${esc(`(rank ${g.numeral})`)}</span></div>`
			)
			.join("");
		const headline = cls
			? `<div style="font-family:${FONT_BODY};font-size:10px;line-height:14px;font-weight:bold;letter-spacing:2px;text-transform:uppercase;color:${C.red}">Most played class</div><div class="h" style="margin-top:2px;font-family:${FONT_HEAD};font-size:26px;line-height:28px;font-weight:bold;text-transform:uppercase;color:${C.ink}">${esc(CLASS_NAMES[cls.classId])}</div><div style="margin-top:2px;font-family:${FONT_BODY};font-size:13px;line-height:18px;color:${C.inkMuted}">${esc(`${Math.round(cls.share * 100)}% of your time on duty${cls.hours ? `, ${plural(cls.hours, "hour")}` : ""}.`)}</div>`
			: "";
		const gainBlock =
			gains.length > 0
				? `<div style="margin-top:12px;font-family:${FONT_BODY};font-size:10px;line-height:14px;font-weight:bold;letter-spacing:2px;text-transform:uppercase;color:${C.red}">Mastery ranks gained</div>${gainHtml}`
				: "";
		const text = [
			cls
				? `Most played class: ${CLASS_NAMES[cls.classId]}, ${Math.round(cls.share * 100)}% of your time on duty.`
				: "",
			gains.length > 0
				? `Mastery ranks gained:\n${gains.map((g) => `- ${CLASS_NAMES[g.classId]} ${g.rank} (rank ${g.numeral})`).join("\n")}`
				: "",
		]
			.filter(Boolean)
			.join("\n");
		classPart = cls
			? media(
					{
						alt: `${CLASS_NAMES[cls.classId]} emblem`,
						height: 105,
						src: asset(ctx, `/assets/tf2/class-${cls.classId}.png`),
						width: 140,
					},
					headline + gainBlock,
					text,
					"paper"
				)
			: raw(gainBlock, text, "paper");
	}

	const awards = data.awards ?? [];
	const boards = (data.leaderboards ?? []).filter(
		(p) => p.place >= 1 && p.place <= 3
	);
	const next = data.nextGoals ?? [];
	const records = recordsPageUrl(ctx, data);

	return parts([
		plate("Combat record", "paper", { top: 0 }),
		stats(tiles, "paper", { bottom: 8 }),
		xpInset(data.xp),
		runPart ? plate("Best run", "paper") : null,
		runPart,
		classPart ? plate("Class report", "paper") : null,
		classPart,
		awards.length > 0
			? plate("New honours", "paper", { note: `${num(awards.length)} new` })
			: null,
		awards.length > 0 ? awardsInset(awards) : null,
		boards.length > 0
			? plate("On the leaderboards", "paper", { note: "Top 3" })
			: null,
		boards.length > 0 ? placements(boards) : null,
		next.length > 0 ? plate("Next goals", "paper") : null,
		next.length > 0 ? goals(next) : null,
		records ? recordsBlock(records) : null,
	]);
}

function quietReport(data: MonthlyReportData, ctx: EmailContext): Part {
	const news = data.whatsNew ?? [];
	const next = data.nextGoals ?? [];
	return parts([
		para(
			[
				`No missions on file for ${data.monthLabel}. That is fine: life happens, even to mercenaries. But Gray Mann's robots did not take the month off, and the bomb does not carry itself back.`,
			],
			"paper"
		),
		inset(
			stats(
				[
					{
						color: C.gold,
						label: "Season level",
						value: num(data.xp.levelEnd),
					},
					{ label: "Missions", value: "0" },
					{ label: "Robots", value: "0" },
				],
				"inset",
				{ bottom: 6 }
			)
		),
		news.length > 0 ? plate("While you were away", "paper") : null,
		news.length > 0
			? bullets(
					news.map((n) => n),
					"paper"
				)
			: null,
		next.length > 0 ? plate("Still within reach", "paper") : null,
		next.length > 0 ? goals(next) : null,
		para(
			"One mission is enough to get your name back on the board. Bring a friend if you are rusty.",
			"paper",
			{ top: 4 }
		),
		button("Back to the front", link(ctx, "/play"), "paper", {
			bottom: 10,
			variant: "red",
		}),
	]);
}

/** The merc's month in Mann vs. Machine. Handles a quiet month too. */
export function monthlyReport(
	data: MonthlyReportData,
	ctx: EmailContext
): RenderedEmail {
	const name = recipient(ctx);
	const quiet = isQuietMonth(data);
	const month = data.monthLabel.split(" ")[0] ?? data.monthLabel;
	const a = data.activity;

	const body = parts([
		hero(
			quiet
				? {
						kicker: `Monthly debrief, ${data.monthLabel}`,
						sub: `Nothing to report this month, ${name}. The robots noticed.`,
						title: "A quiet month on the front",
					}
				: {
						kicker: `Monthly debrief, ${data.monthLabel}`,
						sub: `Prepared for ${name} by order of the Administrator. Here is what you did to Gray Mann's robots this month.`,
						title: "Your month in Mann vs. Machine",
					}
		),
		sheet(quiet ? quietReport(data, ctx) : activeReport(data, ctx), {
			fileNo: `File ${data.monthLabel}`,
			form: "Mann Co. field report",
			stamp: quiet ? "No activity" : "Reviewed",
		}),
		data.newSeason ? seasonBlock(data.newSeason, ctx) : null,
	]);

	const subject = quiet
		? `Your ${month} debrief: the robots missed you`
		: `Your ${month} debrief: ${plural(a.missionsCleared, "mission")} cleared, ${num(a.robotsDestroyed)} robots down`;
	const preheader = quiet
		? `No missions on file for ${data.monthLabel}.${data.newSeason ? ` ${data.newSeason.name} starts ${data.newSeason.startsOn}.` : ""} One run gets you back on the board.`
		: `+${num(data.xp.earned)} XP, level ${num(data.xp.levelStart)} to ${num(data.xp.levelEnd)}.${data.bestRun ? ` Best run: ${data.bestRun.missionName} in ${runTime(data.bestRun.seconds)}.` : ""}`;

	return shell(
		{
			body,
			preheader,
			reason:
				"You got this because you signed up for monthly reports on Renown. It comes once a month, on the first.",
			subject,
			tag: "Monthly debrief",
		},
		ctx
	);
}
