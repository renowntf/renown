import { beforeAll, describe, expect, test } from "bun:test";
import type { LiveMatchPlayer } from "@renown/game-data";

import * as rules from "./portal/live-standing";
import type * as LiveModule from "./use-live-match";

// A merc still on the team screen (or in spectator) is in the match: the
// site finds it, says so plainly, and never shows the merc as down. Right
// after a launch it asks often for a few minutes, and an idle visitor rarely.

let live: typeof LiveModule;

beforeAll(async () => {
	process.env.NEXT_PUBLIC_SERVER_URL = "http://localhost:8787";
	live = await import("./use-live-match");
}, 30_000);

function answer(players: unknown[]) {
	return {
		match: {
			mapId: "mvm_decoy",
			players,
			startedAt: "2026-12-14T10:00:00.000Z",
			updatedAt: "2026-12-14T10:00:05.000Z",
		},
	};
}

function player(fields: Partial<LiveMatchPlayer>): LiveMatchPlayer {
	return {
		alive: true,
		classId: "soldier",
		displayName: "Ana",
		team: "merc",
		...fields,
	} as LiveMatchPlayer;
}

describe("reading the match", () => {
	test("keeps the team screen and spectator, and an older API means on the team", () => {
		const match = live.parseLiveMatch(
			answer([
				{ alive: false, classId: null, displayName: "You", team: "none" },
				{ alive: false, displayName: "Bo", team: "spectator" },
				{ classId: "medic", displayName: "Cy" },
				{ displayName: "Di", team: "blue" },
			])
		);
		expect(match?.players.map((p) => p.team)).toEqual([
			"none",
			"spectator",
			"merc",
			"merc",
		]);
		expect(match?.players[0]?.alive).toBe(false);
		expect(match?.players[0]?.classId).toBeNull();
	});
});

describe("room on the server", () => {
	test("grows for a crowd of mercs, never for the bots that fill the seats", () => {
		const people = (many: number, bot: boolean) =>
			Array.from({ length: many }, (_, index) => ({
				bot,
				displayName: `Merc ${index}`,
			}));
		const most = (players: unknown[]) =>
			live.parseLiveMatch({
				match: { ...answer(players).match, maxPlayers: 6 },
			})?.maxPlayers;
		expect(most([...people(3, false), ...people(5, true)])).toBe(6);
		expect(most(people(8, false))).toBe(8);
	});
});

describe("the board's clock", () => {
	const match = {
		phase: "wave",
		playedSeconds: 100,
		startedAt: "2026-12-14T10:00:00.000Z",
		updatedAt: "2026-12-14T10:05:00.000Z",
	} as const;
	const after = (seconds: number, over: object = {}) =>
		live.boardSeconds(
			{ ...match, ...over },
			Date.parse(match.updatedAt) + seconds * 1000
		);

	test("runs until the signal is lost, then stands still and never goes back", () => {
		expect([0, 10, 30, 31, 300].map((seconds) => after(seconds))).toEqual([
			100, 110, 130, 130, 130,
		]);
		expect(after(31, { playedSeconds: null })).toBe(330);
	});
});

describe("an Attack on Teufort match", () => {
	test("keeps the side the server reported, and none it does not know", () => {
		const body = answer([{ displayName: "Ana" }]);
		const side = (aotSide: unknown) =>
			live.parseLiveMatch({ match: { ...body.match, aotSide } })?.aotSide;
		expect(side("attack")).toBe("attack");
		expect(side("defend")).toBe("defend");
		expect(side("sideways")).toBeUndefined();
		expect(side(null)).toBeUndefined();
	});
});

describe("a device clock that is off", () => {
	test("is measured against the API's, and an older API means it is right", () => {
		const body = answer([{ displayName: "Ana" }]);
		const serverTime = "2026-12-14T10:00:07.000Z";
		const fast = Date.parse(serverTime) + 300_000;
		const read = (value: unknown) =>
			live.parseLiveMatch(
				{ match: { ...body.match, serverTime: value } },
				fast
			);
		expect(read(serverTime)?.skewMs).toBe(-300_000);
		expect(read(undefined)?.skewMs).toBeUndefined();
		expect(read("soon")?.skewMs).toBeUndefined();
	});
});

describe("between waves", () => {
	test("keeps who is ready and when the wave starts, and nothing it was not told", () => {
		const body = answer([
			{ displayName: "Ana", ready: true },
			{ displayName: "Bo", ready: false },
			{ displayName: "Cy" },
			{ displayName: "Di", ready: "yes" },
		]);
		const match = live.parseLiveMatch({
			match: { ...body.match, waveStartsAt: "2026-12-14T10:00:15.000Z" },
		});
		expect(match?.players.map((p) => p.ready)).toEqual([
			true,
			false,
			null,
			null,
		]);
		expect(match?.waveStartsAt).toBe("2026-12-14T10:00:15.000Z");
		expect(live.parseLiveMatch(body)?.waveStartsAt).toBeNull();
		expect(
			live.parseLiveMatch({ match: { ...body.match, waveStartsAt: "soon" } })
				?.waveStartsAt
		).toBeNull();
	});
});

describe("when to ask", () => {
	const idle = { busy: false, inMatch: false, signedIn: true, watching: false };

	test("asks while a server is busy, after a launch, or in a match", () => {
		expect(live.shouldAskLive(idle)).toBe(false);
		expect(live.shouldAskLive({ ...idle, busy: true })).toBe(true);
		expect(live.shouldAskLive({ ...idle, watching: true })).toBe(true);
		expect(live.shouldAskLive({ ...idle, inMatch: true })).toBe(true);
	});

	test("never asks signed out, even right after a launch", () => {
		expect(
			live.shouldAskLive({ ...idle, signedIn: false, watching: true })
		).toBe(false);
	});

	test("asks every 3 s after a launch, never faster for an idle visitor", () => {
		expect(live.livePollDelay(null, true)).toBe(3000);
		expect(live.livePollDelay(null, false)).toBe(live.IDLE_POLL_MS);
		expect(live.livePollDelay("wave", true)).toBe(live.LIVE_POLL_MS);
		expect(live.livePollDelay("wave", false)).toBe(live.LIVE_POLL_MS);
		expect(live.livePollDelay("setup", false)).toBe(live.SETUP_POLL_MS);
		expect(live.SETUP_POLL_MS).toBeLessThan(live.LIVE_POLL_MS);
		expect(live.IDLE_POLL_MS).toBeGreaterThanOrEqual(20_000);
		expect(live.LAUNCH_WATCH_MS).toBe(180_000);
	});
});

describe("a merc not yet on the team", () => {
	test("says where the merc stands", () => {
		expect(rules.mercStanding(player({ classId: null, team: "none" }))).toBe(
			"Choosing a team"
		);
		expect(rules.mercStanding(player({ team: "spectator" }))).toBe(
			"Spectating"
		);
		expect(rules.mercStanding(player({ classId: null }))).toBe(
			"Choosing a class"
		);
		expect(rules.mercStanding(player({}))).toBe("Soldier");
	});

	test("is never down, and only a merc with a class can be", () => {
		const waiting = { alive: false, classId: null };
		expect(rules.isMercDown(player({ ...waiting, team: "none" }))).toBe(false);
		expect(rules.isMercDown(player({ alive: false, team: "spectator" }))).toBe(
			false
		);
		expect(rules.isMercDown(player(waiting))).toBe(false);
		expect(rules.isMercDown(player({ alive: false }))).toBe(true);
		expect(rules.isDeployed(player({ team: undefined }))).toBe(true);
		expect(rules.isDeployed(player({ team: "none" }))).toBe(false);
	});
});

describe("the watch link", () => {
	test("is missing only when the API says the match has no page", () => {
		const read = (watchable?: boolean) => {
			const { match } = answer([{ displayName: "You" }]);
			return live.parseLiveMatch({ match: { ...match, watchable } })?.watchable;
		};
		expect(read(false)).toBe(false);
		expect(read(true)).toBeUndefined();
		expect(read()).toBeUndefined();
	});
});
