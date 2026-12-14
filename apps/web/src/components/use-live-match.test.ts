import { beforeAll, describe, expect, test } from "bun:test";
import type { LiveMatchPlayer } from "@renown/game-data";

import type * as RulesModule from "./portal/live-board-rules";
import type * as LiveModule from "./use-live-match";

// A merc still on the team screen (or in spectator) is in the match: the
// site finds it, says so plainly, and never shows the merc as down. Right
// after a launch it asks often for a few minutes, and an idle visitor rarely.

let live: typeof LiveModule;
let rules: typeof RulesModule;

beforeAll(async () => {
	process.env.NEXT_PUBLIC_SERVER_URL = "http://localhost:8787";
	live = await import("./use-live-match");
	rules = await import("./portal/live-board-rules");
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
		expect(live.livePollDelay(false, true)).toBe(3000);
		expect(live.livePollDelay(false, false)).toBe(live.IDLE_POLL_MS);
		expect(live.livePollDelay(true, true)).toBe(live.LIVE_POLL_MS);
		expect(live.livePollDelay(true, false)).toBe(live.LIVE_POLL_MS);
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
