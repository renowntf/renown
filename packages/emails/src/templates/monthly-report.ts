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
	FONT_LABEL,
	GAME_GOLD,
	hero,
	type LedgerRow,
	label,
	ledger,
	link,
	linkBox,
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
import { recordsPageUrl } from "../records-page";
import type { EmailContext, RenderedEmail } from "../types";
import type { EarnedAward } from "./achievement";
import type {
	MonthlyBestRun,
	MonthlyGoal,
	MonthlyNewSeason,
	MonthlyPlacement,
	MonthlyReportData,
	MonthlyXp,
} from "./monthly-data";

export type * from "./monthly-data";

/** True when the month has nothing on file. */
export function isQuietMonth(
	data: Pick<MonthlyReportData, "activity">
): boolean {
	return data.activity.missionsPlayed <= 0;
}

const PLACE_COLOURS = [
	COIN_COLOURS.australium,
	COIN_COLOURS.silver,
	COIN_COLOURS.bronze,
];

const BOX = `class="bg-box" bgcolor="${C.box}" style="background-color:${C.box};border:1px solid ${C.line};border-radius:8px"`;

/** The small red label, as raw HTML for media blocks. */
function kicker(textValue: string, top = 0): string {
	return `<div class="t-red" style="margin-top:${top}px;font-family:${FONT_LABEL};font-size:12px;line-height:16px;font-weight:bold;letter-spacing:1.5px;text-transform:uppercase;color:${C.link}">${esc(textValue)}</div>`;
}

function muted(textValue: string, top = 4): string {
	return `<div class="t-muted" style="margin-top:${top}px;font-family:${FONT_BODY};font-size:13px;line-height:19px;color:${C.muted}">${esc(textValue)}</div>`;
}

function heading(textValue: string, size: number, top = 2): string {
	return `<div class="t-head" style="margin-top:${top}px;font-family:${FONT_HEAD};font-size:${size}px;line-height:${size + 6}px;font-weight:bold;color:${C.head}">${esc(textValue)}</div>`;
}

/** Goals in a soft box, each with a progress bar. */
function goals(list: readonly MonthlyGoal[]): Part {
	const html = list
		.map((g, i) => {
			const frac = g.target > 0 ? g.current / g.target : 0;
			const unit = g.unit ? ` ${g.unit}` : "";
			const edge =
				i === list.length - 1 ? "" : `border-bottom:1px solid ${C.line};`;
			return `<tr><td class="bd" style="${edge}padding:14px 18px 14px 18px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td class="t-head" style="font-family:${FONT_BODY};font-size:14px;line-height:20px;font-weight:bold;color:${C.head}">${esc(g.label)}</td><td align="right" class="t-muted nw" style="padding-left:8px;font-family:${FONT_BODY};font-size:12px;line-height:20px;color:${C.muted};white-space:nowrap">${esc(`${num(g.current)} / ${num(g.target)}${unit}`)}</td></tr></table><div style="height:8px;line-height:8px;font-size:1px">&nbsp;</div>${bar(frac, "paper", { height: 8 })}${g.reward ? muted(g.reward, 6) : ""}</td></tr>`;
		})
		.join("");
	const text = list
		.map(
			(g) =>
				`- ${g.label}: ${num(g.current)} / ${num(g.target)}${g.unit ? ` ${g.unit}` : ""}${g.reward ? ` (${g.reward})` : ""}`
		)
		.join("\n");
	return raw(
		`<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" ${BOX}>${html}</table>`,
		text,
		"paper",
		{ bottom: 20 }
	);
}

function seasonBlock(
	season: MonthlyNewSeason,
	ctx: EmailContext,
	main: boolean
): Part {
	const dates = season.endsOn
		? `${season.startsOn} to ${season.endsOn}`
		: `Starts ${season.startsOn}`;
	return parts([
		plate("Next up", "paper"),
		label(`${season.name}, ${dates}`, "paper", { bottom: 6, top: 0 }),
		raw(
			heading(`A new season starts ${season.startsOn}`, 22, 0),
			`A new season starts ${season.startsOn}`,
			"paper",
			{ bottom: 12 }
		),
		para(
			season.headline ??
				"Seasons run one calendar month. Fresh contracts, a fresh level track and fresh leaderboards. Your coins, medals and titles stay yours.",
			"paper"
		),
		button(
			`See ${season.name}`,
			link(ctx, season.path ?? "/contracts"),
			"paper",
			{
				variant: main ? "red" : "tan",
			}
		),
	]);
}

function awardKind(a: EarnedAward): string {
	if (a.kind === "coin") {
		return a.tier ? `${COIN_LABELS[a.tier]} coin` : "Coin";
	}
	return a.kind === "medal" ? "Medal" : "Title";
}

function awardsLedger(awards: readonly EarnedAward[]): Part {
	const rows: LedgerRow[] = awards.map((a) => {
		let main: LedgerRow["main"] = { b: a.name };
		if (a.kind === "coin" && a.tier) {
			main = { color: COIN_COLOURS[a.tier], t: a.name };
		} else if (a.kind === "title") {
			main = { color: GAME_GOLD, t: a.name };
		}
		return { detail: `${awardKind(a)}. ${a.description}`, main };
	});
	return ledger(rows, "paper");
}

function placementsLedger(list: readonly MonthlyPlacement[]): Part {
	const rows: LedgerRow[] = list.map((p) => ({
		detail: p.value,
		main: p.boardName,
		value: {
			color: PLACE_COLOURS[p.place - 1] ?? C.head,
			t: ordinal(p.place),
		},
	}));
	return ledger(rows, "paper");
}

function xpBlock(xp: MonthlyXp): Part {
	const levels = xp.levelEnd - xp.levelStart;
	const pct = Math.round((xp.progress ?? 0) * 100);
	const line = `${levels > 0 ? `${plural(levels, "level")} up this month. ` : ""}${pct}% of the way to level ${num(xp.levelEnd + 1)}.`;
	return parts([
		stats(
			[
				{
					color: GAME_GOLD,
					label: `${xp.seasonName} XP this month`,
					value: `+${num(xp.earned)}`,
				},
				{
					label: "Season level",
					value: `${num(xp.levelStart)} to ${num(xp.levelEnd)}`,
				},
			],
			"paper",
			{ bottom: 12 }
		),
		raw(
			`${bar(xp.progress ?? 0, "paper", { fill: GAME_GOLD })}${muted(line, 8)}`,
			line,
			"paper",
			{
				bottom: 20,
			}
		),
	]);
}

function runBlock(run: MonthlyBestRun, ctx: EmailContext): Part {
	const where = [run.mapName, run.difficulty].filter(Boolean).join(", ");
	const placeLine = run.place
		? `${ordinal(run.place)} on the ${run.boardName ?? where} board`
		: null;
	const html =
		kicker(where) +
		heading(run.missionName, 20, 4) +
		heading(runTime(run.seconds), 30, 8) +
		(placeLine
			? `<div class="t-red" style="margin-top:4px;font-family:${FONT_BODY};font-size:14px;line-height:20px;font-weight:bold;color:${C.link}">${esc(placeLine)}</div>`
			: "");
	const text = `${run.missionName} (${where}): ${runTime(run.seconds)}${placeLine ? `, ${placeLine}` : ""}`;
	const img =
		run.mapImagePath ??
		(run.mapId ? `/assets/maps/${encodeURIComponent(run.mapId)}.png` : null);
	if (!img) {
		return raw(html, text, "paper", { bottom: 20 });
	}
	return media(
		{
			alt: `${run.mapName} map`,
			height: 124,
			src: asset(ctx, img),
			width: 220,
		},
		html,
		text,
		"paper",
		{ bottom: 20 }
	);
}

function classBlock(data: MonthlyReportData, ctx: EmailContext): Part | null {
	const cls = data.mostPlayedClass;
	const gains = data.masteryGains ?? [];
	if (!cls && gains.length === 0) {
		return null;
	}
	const share = cls
		? `${Math.round(cls.share * 100)}% of your time on duty${cls.hours ? `, ${plural(cls.hours, "hour")}` : ""}.`
		: "";
	const headline = cls
		? kicker("Most played class") +
			heading(CLASS_NAMES[cls.classId], 24, 4) +
			muted(share)
		: "";
	const gainHtml =
		gains.length > 0
			? kicker("Mastery ranks gained", cls ? 14 : 0) +
				gains
					.map(
						(g) =>
							`<div class="t-ink" style="margin-top:6px;font-family:${FONT_BODY};font-size:14px;line-height:20px;color:${C.ink}"><strong class="t-head" style="color:${C.head}">${esc(`${CLASS_NAMES[g.classId]} ${g.rank}`)}</strong> <span class="t-muted" style="color:${C.muted}">${esc(`(rank ${g.numeral})`)}</span></div>`
					)
					.join("")
			: "";
	const text = [
		cls ? `Most played class: ${CLASS_NAMES[cls.classId]}, ${share}` : "",
		gains.length > 0
			? `Mastery ranks gained:\n${gains.map((g) => `- ${CLASS_NAMES[g.classId]} ${g.rank} (rank ${g.numeral})`).join("\n")}`
			: "",
	]
		.filter(Boolean)
		.join("\n");
	if (!cls) {
		return raw(gainHtml, text, "paper", { bottom: 20 });
	}
	return media(
		{
			alt: `${CLASS_NAMES[cls.classId]} emblem`,
			height: 105,
			src: asset(ctx, `/assets/tf2/class-${cls.classId}.png`),
			width: 140,
		},
		headline + gainHtml,
		text,
		"paper",
		{ bottom: 20 }
	);
}

/** The share block for the merc's records page, shown only while it is open. */
function recordsBlock(records: string): Part {
	return parts([
		plate("Your records", "paper"),
		para(
			"Every run, coin and placement this month is on your records page. Send it to the squad, or to the Soldier who says he carried you.",
			"paper"
		),
		linkBox(records, "paper", { bottom: 16 }),
		button("Share my records", records, "paper"),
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
	];
	if (a.giantsDestroyed !== undefined && a.giantsDestroyed !== null) {
		tiles.push({ label: "Giants downed", value: num(a.giantsDestroyed) });
	}
	if (a.tanksDestroyed !== undefined && a.tanksDestroyed !== null) {
		tiles.push({ label: "Tanks destroyed", value: num(a.tanksDestroyed) });
	}
	if (a.hoursPlayed !== undefined && a.hoursPlayed !== null) {
		tiles.push({ label: "Hours on duty", value: num(a.hoursPlayed) });
	}
	const classPart = classBlock(data, ctx);
	const awards = data.awards ?? [];
	const boards = (data.leaderboards ?? []).filter(
		(p) => p.place >= 1 && p.place <= 3
	);
	const next = data.nextGoals ?? [];
	const records = recordsPageUrl(ctx, data);

	return parts([
		plate("Combat record", "paper", { top: 0 }),
		stats(tiles, "paper"),
		data.xp ? xpBlock(data.xp) : null,
		data.bestRun ? plate("Best run", "paper") : null,
		data.bestRun ? runBlock(data.bestRun, ctx) : null,
		classPart ? plate("Class report", "paper") : null,
		classPart,
		awards.length > 0
			? plate("New honours", "paper", { note: `${num(awards.length)} new` })
			: null,
		awards.length > 0 ? awardsLedger(awards) : null,
		boards.length > 0
			? plate("On the leaderboards", "paper", { note: "Top 3" })
			: null,
		boards.length > 0 ? placementsLedger(boards) : null,
		next.length > 0 ? plate("Next goals", "paper") : null,
		next.length > 0 ? goals(next) : null,
		records ? recordsBlock(records) : null,
	]);
}

function quietReport(data: MonthlyReportData, ctx: EmailContext): Part {
	const news = data.whatsNew ?? [];
	const next = data.nextGoals ?? [];
	const tiles: Stat[] = [
		{ label: "Missions", value: "0" },
		{ label: "Robots", value: "0" },
	];
	if (data.xp) {
		tiles.unshift({
			color: GAME_GOLD,
			label: "Season level",
			value: num(data.xp.levelEnd),
		});
	}
	return parts([
		para(
			`No missions on file for ${data.monthLabel}. That's fine: life happens, even to mercenaries. But Gray Mann's robots didn't take the month off, and the bomb doesn't carry itself back.`,
			"paper"
		),
		stats(tiles, "paper"),
		news.length > 0 ? plate("While you were away", "paper") : null,
		news.length > 0 ? bullets([...news], "paper") : null,
		next.length > 0 ? plate("Still within reach", "paper") : null,
		next.length > 0 ? goals(next) : null,
		para(
			"One mission is enough to get your name back on the board. Bring a friend if you're rusty.",
			"paper",
			{ top: 4 }
		),
		button("Back to the front", link(ctx, "/play"), "paper", {
			variant: "red",
		}),
	]);
}

/** The inbox line of an active month: its XP, or its waves without one. */
function activePreheader(data: MonthlyReportData): string {
	const { activity, bestRun, xp } = data;
	const first = xp
		? `+${num(xp.earned)} XP, level ${num(xp.levelStart)} to ${num(xp.levelEnd)}.`
		: `${plural(activity.wavesCleared, "wave")} cleared in ${plural(activity.missionsPlayed, "mission")}.`;
	return bestRun
		? `${first} Best run: ${bestRun.missionName} in ${runTime(bestRun.seconds)}.`
		: first;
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
	const earned = data.xp ? ", what you earned, and what's next" : "";
	// One red button per email: a quiet month's is "Back to the front".
	const seasonIsMain = !quiet;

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
						sub: `Here's your month, ${name}: what you did to Gray Mann's robots${earned}.`,
						title: "Your month in Mann vs. Machine",
					}
		),
		sheet(quiet ? quietReport(data, ctx) : activeReport(data, ctx), {
			fileNo: data.monthLabel,
			form: "Field report",
			stamp: quiet ? "No activity" : "Reviewed",
		}),
		data.newSeason ? seasonBlock(data.newSeason, ctx, seasonIsMain) : null,
	]);

	const subject = quiet
		? `Your ${month} debrief: the robots missed you`
		: `Your ${month} debrief: ${plural(a.missionsCleared, "mission")} cleared, ${num(a.robotsDestroyed)} robots down`;
	const preheader = quiet
		? `No missions on file for ${data.monthLabel}.${data.newSeason ? ` ${data.newSeason.name} starts ${data.newSeason.startsOn}.` : ""} One run gets you back on the board.`
		: activePreheader(data);

	return shell(
		{
			body,
			preheader,
			reason:
				"You got this because you signed up for monthly reports on Renown. It comes once a month, at its start.",
			subject,
			tag: "Monthly debrief",
		},
		ctx
	);
}
