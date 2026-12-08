import { expect, setSystemTime } from "bun:test";
import type { PartyStatus } from "@renown/game-data";

import {
	database,
	heartbeat,
	partyUp,
	post,
	request,
	second,
	syncToken,
} from "./party-routes-harness";

// What the arrival tests (party-arrived-routes, party-arrived-reset-routes)
// share: a party of two matched on teufort-01, the game server's arrival
// call and its live match report, and each member's `arrivedAt` as one
// player sees it. Example data only: made-up mercs, servers and times.

export const NOW = Date.parse("2026-12-08T08:00:00.000Z");
export const TICKETS = "renown_queue_tickets";
export const PARTIES = "renown_parties";
const SERVER = "teufort-01";

/** The game server asks for a merc's settings, which notes the arrival. */
export async function arrive(
	steamId: string,
	serverId = SERVER
): Promise<void> {
	const query = new URLSearchParams({ serverId, steamId });
	const response = await request(`/api/renown/player-config?${query}`, {
		headers: { authorization: `Bearer ${syncToken}` },
	});
	expect(response.status).toBeLessThan(500);
}

/**
 * The server's live match report: the mercs on RED by Steam ID, the run and
 * its phase. Sent at the current (test) time.
 */
export async function liveReport(
	steamIds: readonly string[],
	fields: { phase?: string; runId?: string; serverId?: string } = {}
): Promise<void> {
	const sentAt = new Date().toISOString();
	const response = await request("/api/renown/server-live", {
		body: JSON.stringify({
			connectAddress: "203.0.113.5:27015",
			ducksEarned: 0,
			label: "Example Missions",
			map: "mvm_example",
			maxPlayers: 6,
			missionId: "example_mission",
			mode: "rift",
			phase: fields.phase ?? "wave",
			players: steamIds.map((steamId, index) => ({
				alive: true,
				bot: false,
				credits: 0,
				damage: 0,
				healing: 0,
				name: `Example Merc ${index + 1}`,
				steamId,
				support: 0,
				tankDamage: 0,
				uid: index + 1,
			})),
			runId: fields.runId ?? "example-run-1",
			serverId: fields.serverId ?? SERVER,
			startedAt: new Date(NOW).toISOString(),
			syncedAt: sentAt,
			wave: 1,
			waveStars: [],
		}),
		headers: {
			authorization: `Bearer ${syncToken}`,
			"content-type": "application/json",
		},
		method: "POST",
	});
	expect(response.status).toBe(202);
}

/** Each member's `arrivedAt`, by Steam ID, as the signed-in player sees it. */
export function arrivals(
	answer: PartyStatus
): Record<string, string | null | undefined> {
	return Object.fromEntries(
		(answer.party?.members ?? []).map((member) => [
			member.steamId,
			member.arrivedAt,
		])
	);
}

/** An ISO 8601 UTC time `ms` after NOW, as the answer writes it. */
export function at(ms = 0): string {
	return new Date(NOW + ms).toISOString();
}

/** Sets the clock `ms` after NOW. */
export function clockAt(ms: number): void {
	setSystemTime(new Date(NOW + ms));
}

/** The leader and `second` queue together and get slots on teufort-01. */
export async function pairMatched(): Promise<void> {
	setSystemTime(new Date(NOW));
	database.seed("renown_server_heartbeats", [heartbeat({ players: 2 })]);
	await partyUp(second);
	const queued = await post("/queue");
	expect(queued.data.queue?.stage).toBe("ready");
	expect(queued.data.queue?.match?.serverId).toBe(SERVER);
}
