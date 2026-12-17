import { beforeEach, describe, expect, test } from "bun:test";
import type { PlaylistEntry } from "@renown/game-data";

import { serverEntry } from "./matchmaking";
import {
	database,
	defaultRun,
	makePayload,
	postJson,
	request,
	resetRouteInvariants,
	syncToken,
	useRenownRoutes,
} from "./renown-routes-harness";

// The side of an AOT mission (issue #177): the API sends it with the
// mission, and tells an Attack entry from the Defend one of a popfile by
// the side the game server reports.

useRenownRoutes();

function aotEntry(side: "attack" | "defend"): PlaylistEntry {
	return {
		aotRouteId: side === "attack" ? "badlands-attack" : "badlands",
		aotSide: side,
		contractId: null,
		difficulty: "advanced",
		id: `missions:cp_badlands_adv${side === "attack" ? "+attack" : ""}`,
		mapId: "cp_badlands",
		mapLabel: "Badlands",
		mode: "rift",
		objective: "none",
		popfile: "cp_badlands_adv",
		startWave: 1,
		subtitle: "",
		title: "Badlands",
		waves: 6,
		workshopId: null,
	};
}

const DEFEND = aotEntry("defend");
const ATTACK = aotEntry("attack");

describe("AOT sides in matchmaking", () => {
	test("a server's side picks between the Attack and Defend entry", () => {
		const entries = [DEFEND, ATTACK];
		const report = { map: "cp_badlands", missionId: "cp_badlands_adv" };
		expect(serverEntry({ ...report, aotSide: "attack" }, entries)).toBe(ATTACK);
		expect(serverEntry({ ...report, aotSide: "defend" }, entries)).toBe(DEFEND);
		// An older server reports no side: it plays Defend.
		expect(serverEntry(report, entries)).toBe(DEFEND);
		expect(serverEntry({ ...report, aotSide: "defend" }, [ATTACK])).toBe(
			ATTACK
		);
	});

	test("the playlist server answer carries the side of now and next", async () => {
		const schedule = (await (
			await request("/api/renown/playlists")
		).json()) as {
			playlists: {
				current: { entries: PlaylistEntry[] };
				playlist: { id: string };
			}[];
		};
		let checked = 0;
		for (const state of schedule.playlists) {
			for (const [index, entry] of state.current.entries.entries()) {
				const query = new URLSearchParams({
					map: entry.mapId,
					popfile: entry.popfile ?? "",
					side: entry.aotSide ?? "",
				});
				const answer = (await (
					await request(
						`/api/renown/playlists/${state.playlist.id}/server?${query}`
					)
				).json()) as {
					aotSide: string | null;
					inWindow: boolean;
					next: { aotSide: string | null; popfile: string };
				};
				expect(answer.inWindow).toBe(true);
				expect(answer.aotSide).toBe(entry.aotSide);
				const entries = state.current.entries;
				const next = entries[(index + 1) % entries.length];
				if (entries.findIndex((other) => other.id === entry.id) === index) {
					expect(answer.next.aotSide).toBe(next?.aotSide ?? null);
				}
				checked += 1;
			}
		}
		expect(checked).toBeGreaterThan(0);
		expect(
			(await request("/api/renown/playlists/missions/server?side=blu")).status
		).toBe(400);
	});
});

describe("AOT sides a game server reports", () => {
	const auth = { authorization: `Bearer ${syncToken}` };

	beforeEach(resetRouteInvariants);

	function heartbeat(fields: Record<string, unknown>) {
		return postJson(
			"/api/renown/server-heartbeat",
			{
				connectAddress: "missions.example.test:27015",
				label: "Missions",
				map: "cp_badlands",
				maxPlayers: 6,
				missionId: "cp_badlands_adv",
				mode: "rift",
				players: 1,
				sequence: 1,
				serverId: "teufort-01",
				status: "live",
				syncedAt: new Date().toISOString(),
				...fields,
			},
			auth
		);
	}

	async function listedSide() {
		const { servers } = (await (
			await request("/api/renown/activity")
		).json()) as { servers: { aotSide?: string }[] };
		expect(servers).toHaveLength(1);
		return servers[0]?.aotSide;
	}

	test("a heartbeat with a side is listed with it", async () => {
		expect((await heartbeat({ aotSide: "defend" })).status).toBe(202);
		expect(await listedSide()).toBe("defend");
	});

	test("a heartbeat without one, from an older plugin, is taken as before", async () => {
		expect((await heartbeat({})).status).toBe(202);
		expect(await listedSide()).toBeUndefined();
		// Any other side is refused, as every bad heartbeat is.
		expect((await heartbeat({ aotSide: "blu", sequence: 2 })).status).toBe(403);
	});

	test("a sync is taken with and without the run's side", async () => {
		const sync = (sequence: number, run: object) =>
			postJson(
				"/api/renown/server-sync",
				{ ...makePayload({ sequence }), run },
				auth
			);
		expect((await sync(1, defaultRun)).status).toBe(202);
		expect((await sync(2, { ...defaultRun, aotSide: "defend" })).status).toBe(
			202
		);
		expect(database.documents("renown_server_progress")).toHaveLength(1);
	});

	test("a live report is taken with and without the side", async () => {
		const live = (fields: object) =>
			postJson(
				"/api/renown/server-live",
				{
					connectAddress: "203.0.113.10:27017",
					ducksEarned: 0,
					label: "Missions",
					map: "cp_badlands",
					maxPlayers: 6,
					missionId: "cp_badlands_adv",
					mode: "rift",
					phase: "setup",
					players: [],
					runId: "run-aot-side",
					serverId: "teufort-01",
					startedAt: new Date(Date.now() - 30_000).toISOString(),
					syncedAt: new Date().toISOString(),
					wave: 1,
					waveStars: [],
					...fields,
				},
				auth
			);
		expect((await live({})).status).toBe(202);
		expect((await live({ aotSide: "defend" })).status).toBe(202);
	});
});
