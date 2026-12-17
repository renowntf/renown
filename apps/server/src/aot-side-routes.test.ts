import { describe, expect, test } from "bun:test";
import type { PlaylistEntry } from "@renown/game-data";

import { serverEntry } from "./matchmaking";
import { request, useRenownRoutes } from "./renown-routes-harness";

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
