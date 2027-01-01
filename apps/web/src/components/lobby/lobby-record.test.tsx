import { beforeAll, describe, expect, test } from "bun:test";
import {
	buildLevelsAnswer,
	casualXpRequiredForLevel,
	getCasualProgression,
	getPortalSnapshot,
	type PortalSnapshot,
	SERVERS_CLOSED,
} from "@renown/game-data";
import { renderToStaticMarkup } from "react-dom/server";

import type { PrestigeStrip as PrestigeStripType } from "../portal/prestige-strip";
import type { RecordState } from "../record-state";
import type { LobbyRecordPanel as LobbyRecordPanelType } from "./lobby-record";

// The service record in the lobby's Today list (Jia Wei, 9 Dec: "today i shud
// be able to see my season level and all those xp etc"). A merc with games
// sees each number, a new account the way to a first mission and no grid of
// zeros, a guest the sign-in steps, and nothing shows before it has loaded.
// XP earned on the site counts in the level before the first game too.

let LobbyRecordPanel: typeof LobbyRecordPanelType;
let PrestigeStrip: typeof PrestigeStripType;

beforeAll(async () => {
	// The web env needs an API address to load.
	process.env.NEXT_PUBLIC_SERVER_URL = "http://localhost:8787";
	({ LobbyRecordPanel } = await import("./lobby-record"));
	({ PrestigeStrip } = await import("../portal/prestige-strip"));
}, 30_000);

const SEASON_XP = casualXpRequiredForLevel(12) + 340;
const SEASON = getCasualProgression(SEASON_XP);
const CAREER = getCasualProgression(48_000);

function snapshotWith(
	progression: Partial<PortalSnapshot["progression"]> = {}
): PortalSnapshot {
	const base = getPortalSnapshot(new Date("2026-12-09T08:00:00Z"));
	return { ...base, progression: { ...base.progression, ...progression } };
}

const PLAYED = snapshotWith({
	bestWave: 7,
	careerGrade: CAREER.grade,
	careerLevel: CAREER.level,
	careerXp: 48_000,
	missionsCompleted: 23,
	seasonGrade: SEASON.grade,
	seasonLevel: SEASON.level,
	seasonTier: SEASON.tier,
	seasonXp: SEASON_XP,
	seasonXpForLevel: SEASON.xpForLevel,
	seasonXpToNext: SEASON.xpToNext,
});

// Never in a game: every XP came from the site.
const SITE_XP = casualXpRequiredForLevel(2) + 250;
const SITE = getCasualProgression(SITE_XP);
const SITE_ONLY = snapshotWith({
	careerGrade: SITE.grade,
	careerLevel: SITE.level,
	careerXp: SITE_XP,
	seasonGrade: SITE.grade,
	seasonLevel: SITE.level,
	seasonTier: SITE.tier,
	seasonXp: SITE_XP,
	seasonXpForLevel: SITE.xpForLevel,
	seasonXpToNext: SITE.xpToNext,
});

const LEVELS = buildLevelsAnswer({
	careerXp: 48_000,
	classSeconds: {},
	classXp: {},
	paid: [],
	seasonNumber: 1,
	seasonOvertimeXp: 26_000,
	steamId: "76561198000000000",
	weaponCounts: {},
});

function noPlay() {
	// The panel's Play button opens the picker; no picker in a static render.
}

function render(props: {
	authenticated: boolean;
	closed?: boolean;
	levels?: typeof LEVELS | null;
	snapshot?: PortalSnapshot;
	state?: RecordState;
	statsOpen?: boolean;
}): string {
	const snapshot = props.snapshot ?? PLAYED;
	return renderToStaticMarkup(
		<LobbyRecordPanel
			authenticated={props.authenticated}
			closed={props.closed ?? false}
			onPlay={noPlay}
			prestige={
				props.levels ? (
					<PrestigeStrip answer={props.levels} running={snapshot.season} />
				) : null
			}
			record={{ retry: noPlay, state: props.state ?? "ready" }}
			snapshot={snapshot}
			statsOpen={props.statsOpen ?? true}
		/>
	).replaceAll("<!-- -->", "");
}

function tally(html: string, label: string): string | undefined {
	return html.match(new RegExp(`<dt>${label}</dt><dd>([^<]*)</dd>`))?.[1];
}

describe("the lobby's service record", () => {
	test("no Top mercs link while the leaderboards have no board", () => {
		const html = render({
			authenticated: true,
			levels: LEVELS,
			statsOpen: false,
		});
		expect(html).toContain('<h3 id="lb-record-title">Service record');
		expect(html).not.toContain('href="/records?view=leaderboards"');
		expect(html).not.toContain("Top mercs");
	});

	test("a merc with games sees each number of their record", () => {
		const html = render({ authenticated: true, levels: LEVELS });
		expect(html).toContain('<h3 id="lb-record-title">Service record');
		expect(html).toContain('href="/records?view=leaderboards"');
		expect(html).toContain(`Season level ${SEASON.level}`);
		expect(html).toContain(`<p class="pl-rank__name">${SEASON.grade}</p>`);
		expect(html).toContain("pl-rank");
		expect(html).toContain("/assets/tf2/badges/0-");
		const toNext = SEASON.xpToNext - SEASON_XP;
		expect(html).toContain(
			`${toNext.toLocaleString("en-US")} XP to level ${SEASON.level + 1}`
		);
		expect(html).toContain(
			`aria-valuetext="340 of ${(SEASON.xpToNext - SEASON.xpForLevel).toLocaleString("en-US")} XP, ${toNext.toLocaleString("en-US")} XP to level ${SEASON.level + 1}"`
		);
		expect(tally(html, "Missions cleared")).toBe("23");
		expect(tally(html, "Best wave")).toBe("7");
		expect(tally(html, "Career level")).toBe(String(CAREER.level));
		// Prestige and the season's stars, from the levels answer.
		expect(html).toContain("ml-prestige");
		expect(html).toContain(`Rank ${LEVELS.prestige.rank}`);
		expect(LEVELS.season.stars).toBeGreaterThan(0);
		expect(html).toContain(`${LEVELS.season.stars} season stars`);
	});

	test("a new account sees the way to a first mission, not a grid of zeros", () => {
		const html = render({
			authenticated: true,
			levels: LEVELS,
			snapshot: snapshotWith(),
		});
		expect(html).toContain("No missions yet");
		expect(html).toContain("Pick a mission");
		expect(html).not.toContain("0 XP");
		expect(html).not.toContain("pl-tally");
		expect(html).not.toContain("Missions cleared");
		expect(html).not.toContain("ml-prestige");
	});

	test("a guest sees the sign-in steps", () => {
		const html = render({ authenticated: false });
		expect(html).toContain("Start your record");
		expect(html).toContain("SIGN IN WITH STEAM");
		expect(html).not.toContain("pl-tally");
		expect(html).not.toContain("Season level");
	});

	test("a guest while the servers are closed is asked to enlist", () => {
		const html = render({ authenticated: false, closed: true });
		expect(html).toContain("ENLIST WITH STEAM");
		expect(html).toContain(SERVERS_CLOSED);
	});

	test("a merc with XP from the site and no games sees their level and the way to a first mission", () => {
		const html = render({
			authenticated: true,
			levels: LEVELS,
			snapshot: SITE_ONLY,
		});
		const toNext = SITE.xpToNext - SITE_XP;
		expect(html).toContain("Season level 2");
		expect(html).toContain(
			`<span>${SITE_XP.toLocaleString("en-US")} XP</span>`
		);
		expect(html).toContain(
			`aria-valuetext="250 of ${(SITE.xpToNext - SITE.xpForLevel).toLocaleString("en-US")} XP, ${toNext.toLocaleString("en-US")} XP to level 3"`
		);
		expect(html).toContain("Pick a mission");
		expect(html).not.toContain("No missions yet");
		expect(html).not.toContain("pl-tally");
	});

	test("a merc with games gets their tally, not the first mission button", () => {
		const html = render({ authenticated: true, levels: LEVELS });
		expect(html).toContain("pl-tally");
		expect(html).not.toContain("Pick a mission");
	});

	test("before the record loads it shows its shape and no numbers", () => {
		const html = render({ authenticated: true, state: "loading" });
		expect(html).toContain('aria-busy="true"');
		expect(html).toContain("Loading your service record");
		// The shared skeleton: a badge, three lines and three tallies.
		expect(html.match(/data-slot="skeleton"/g)).toHaveLength(7);
		expect(html).not.toContain("pl-tally");
		expect(html).not.toContain("No missions yet");
		expect(html).not.toContain(" XP");
	});

	test("a record that did not load says so, with another try", () => {
		for (const [state, title] of [
			["error", "Could not load your service record"],
			["offline", "No connection"],
		] as const) {
			const html = render({ authenticated: true, state });
			expect(html).toContain(title);
			expect(html).toContain("Try again</button>");
			expect(html).not.toContain("aria-busy");
			expect(html).not.toContain("No missions yet");
		}
	});
});
