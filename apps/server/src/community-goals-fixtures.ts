import { expect } from "bun:test";
import {
	type CommunityGoalDefinition,
	findMissionWaves,
} from "@renown/game-data";

import { siteAccepts } from "./community-goals-site-check";
import {
	database,
	MISSION,
	ORIGIN,
	request,
	syncToken,
} from "./community-goals-routes-harness";
import { startingXp } from "./test-helpers/sync-payload";

// The mercs, syncs and reads of the community goal route tests
// (community-goals-routes, community-goals-vote-routes).

export const merc = {
	id: "community-merc-1",
	name: "Example Merc",
	steamId: "76561198000044001",
};
export const other = {
	id: "community-merc-2",
	name: "Example Other",
	steamId: "76561198000044002",
};
export const EMAIL_ONLY = { id: "community-email-only", name: "Example Email" };

/** The Tuesday that week opens, while its vote is open. */
export const TUESDAY = Date.parse("2027-03-09T05:00:00.000Z");

export interface SyncOptions {
	cleared?: boolean;
	playerClass?: "demoman" | "medic";
	playlistId?: "expeditions" | "missions";
	sequence: number;
	serverId?: string;
	stats: Record<string, number>;
	steamId?: string;
	wave?: number;
}

export function syncBody(options: SyncOptions): string {
	const waves = findMissionWaves(MISSION) ?? 7;
	return JSON.stringify({
		contracts: [],
		map: "mvm_decoy",
		mode: "rift",
		...(options.playerClass ? { playerClass: options.playerClass } : {}),
		...(options.playlistId ? { playlistId: options.playlistId } : {}),
		run: {
			completed: options.cleared === true,
			ducksEarned: 0,
			durationSeconds: 600,
			missionId: MISSION,
			runId: `community-run-${options.steamId ?? merc.steamId}`,
			stars: 0,
			wave: options.cleared ? waves : (options.wave ?? 1),
			waveStars: options.cleared ? [] : [3],
		},
		sequence: options.sequence,
		serverId: options.serverId ?? "teufort-01",
		stats: options.stats,
		steamId: options.steamId ?? merc.steamId,
		syncedAt: new Date().toISOString(),
		xp: startingXp(),
	});
}

export interface SyncAnswer {
	birthday: { grants: { label: string; xp: number }[] };
	error?: string;
}

export async function rawSync(options: SyncOptions): Promise<Response> {
	return request("/api/renown/server-sync", {
		body: syncBody(options),
		headers: {
			authorization: `Bearer ${syncToken}`,
			"content-type": "application/json",
		},
		method: "POST",
	});
}

export async function sync(options: SyncOptions): Promise<SyncAnswer> {
	const response = await rawSync(options);
	const data = (await response.json()) as SyncAnswer;
	expect(data.error).toBeUndefined();
	expect(response.status).toBe(202);
	return data;
}

export interface Entry {
	contributors: number;
	definition: CommunityGoalDefinition;
	me: {
		bySource: Record<string, { count: number; damage: number }>;
		damage: number;
		rank: number | null;
		vote: string | null;
	} | null;
	state: {
		ballot: {
			counts: Record<string, number>;
			open: boolean;
			options: { id: string }[];
		} | null;
		goalId: string;
		hp: number;
		maxHp: number;
		status: string;
	};
	top: { damage: number; displayName: string; rank: number }[];
}

export async function goals(): Promise<{
	entries: Entry[];
	response: Response;
}> {
	const response = await request("/api/renown/community-goals");
	expect(response.status).toBe(200);
	const body = (await response.json()) as { goals: unknown[] };
	expect(Array.isArray(body.goals)).toBe(true);
	for (const entry of body.goals) {
		expect(siteAccepts(entry)).toBe(true);
	}
	return { entries: body.goals as Entry[], response };
}

export function weeklyOf(entries: Entry[]): Entry {
	const found = entries.find((entry) => entry.definition.cadence === "weekly");
	if (!found) {
		throw new Error("no weekly goal");
	}
	return found;
}

export async function vote(goalId: string, optionId: string, origin = ORIGIN) {
	return request(`/api/renown/community-goals/${goalId}/vote`, {
		body: JSON.stringify({ optionId }),
		headers: { "content-type": "application/json", origin },
		method: "POST",
	});
}

export function counts(collection: string, id: string): Record<string, number> {
	const row = database.documents(collection).find((entry) => entry._id === id);
	return (row?.counts ?? {}) as Record<string, number>;
}

/** Seeds one hour of counts for the community and for each merc. */
export function seedHour(
	at: number,
	perMerc: Record<string, Record<string, number>>
) {
	const hour = new Date(at);
	const total: Record<string, number> = {};
	for (const mercCounts of Object.values(perMerc)) {
		for (const [key, value] of Object.entries(mercCounts)) {
			total[key] = (total[key] ?? 0) + value;
		}
	}
	database.seed("renown_community_tallies", [
		...database.documents("renown_community_tallies"),
		{ _id: hour.toISOString(), at: hour, counts: total },
	]);
	database.seed("renown_community_merc_tallies", [
		...database.documents("renown_community_merc_tallies"),
		...Object.entries(perMerc).map(([steamId, mercCounts]) => ({
			_id: `${steamId}:${hour.toISOString()}`,
			at: hour,
			counts: mercCounts,
			steamId,
		})),
	]);
}
