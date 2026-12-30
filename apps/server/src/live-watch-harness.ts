import { expect } from "bun:test";
import { MVM_MISSIONS, parseWatchList } from "@renown/game-data";

import { request, syncToken } from "./renown-routes-harness";

// What the watch page tests (live-watch-routes, live-reads) share: a game
// server's live report, the row of a finished run, and the page's list as
// anyone reads it. Example data only.

export const headers = { authorization: `Bearer ${syncToken}` };
export const mission: (typeof MVM_MISSIONS)[number] = (() => {
	const [first] = MVM_MISSIONS;
	if (!first) {
		throw new Error("The mission list is empty");
	}
	return first;
})();
export const steamA = "76561198000000041";
export const steamB = "76561198000000042";

export function merc(uid: number, steamId: string, bot = false, ping?: number) {
	return {
		alive: true,
		bot,
		classId: "soldier",
		contracts: [{ id: "not-a-real-contract", progress: 3, startProgress: 0 }],
		credits: 100,
		damage: 900,
		healing: 0,
		name: bot ? "Bot Soldier" : `Merc ${uid}`,
		...(ping === undefined ? {} : { ping }),
		...(bot ? {} : { steamId }),
		support: 0,
		tankDamage: 0,
		uid,
		xpEarned: 300,
	};
}

export function report(serverId: string, players: ReturnType<typeof merc>[]) {
	return {
		connectAddress: "203.0.113.10:27015",
		ducksEarned: 1,
		label: `Server ${serverId}`,
		map: mission.mapId,
		maxPlayers: 6,
		missionId: mission.id,
		mode: "rift",
		phase: "wave",
		players,
		runId: `run-${serverId}`,
		serverId,
		startedAt: new Date(Date.now() - 60_000).toISOString(),
		syncedAt: new Date().toISOString(),
		wave: 2,
		waveStars: [3],
	};
}

export async function list() {
	const response = await request("/api/renown/watch");
	expect(response.status).toBe(200);
	expect(response.headers.get("cache-control")).toBe("public, max-age=2");
	const text = await response.text();
	return { answer: parseWatchList(JSON.parse(text)), text };
}

/** One merc's row of a finished run. */
export function ranRow(runId: string, minutesAgo: number, over: object = {}) {
	return {
		map: mission.mapId,
		missionId: mission.id,
		mode: "rift",
		runId,
		serverId: "expeditions-01",
		steamId: steamA,
		syncedAt: new Date(Date.now() - minutesAgo * 60_000),
		wave: 2,
		...over,
	};
}

export async function recentIds() {
	return (await list()).answer?.recent.map((run) => run.id);
}
