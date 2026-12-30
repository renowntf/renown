// What the server reads for a lobby page's first HTML (play-seed.tsx): the
// play gate and the live servers, as the API answers anyone. No browser code
// here, so the server and the browser read an answer the same way.

import type { ActivityServer } from "@renown/game-data";

import { isRecord } from "@/lib/api-read";

/** Where the API says whether play is open, and how many have enlisted. */
export const ENLISTMENT_PATH = "/api/renown/enlistment";
/** Where the API answers the live servers. */
export const ACTIVITY_PATH = "/api/renown/activity";

export interface GateAnswer {
	open: boolean;
	recruits: number;
}

export interface PlaySeed {
	/** Null: the server had no answer in time. */
	gate: GateAnswer | null;
	servers: readonly ActivityServer[] | null;
}

/** The gate's two public facts, or null when an answer lacks them. */
export function parseGateAnswer(value: unknown): GateAnswer | null {
	if (
		!isRecord(value) ||
		typeof value.open !== "boolean" ||
		typeof value.recruits !== "number"
	) {
		return null;
	}
	return {
		open: value.open,
		recruits: Math.max(0, Math.trunc(value.recruits)),
	};
}

function isServer(value: unknown): value is ActivityServer {
	return (
		isRecord(value) &&
		typeof value.id === "string" &&
		typeof value.label === "string" &&
		typeof value.mapId === "string" &&
		typeof value.mission === "string" &&
		typeof value.mode === "string" &&
		typeof value.players === "number" &&
		typeof value.maxPlayers === "number"
	);
}

/**
 * The live servers to draw until the browser has its own answer. Without
 * their addresses, so nobody joins by an answer that may be half a minute
 * old, and without the names of the mercs on them.
 */
export function parseSeedServers(value: unknown): ActivityServer[] | null {
	if (!(isRecord(value) && Array.isArray(value.servers))) {
		return null;
	}
	return value.servers
		.filter(isServer)
		.map((server) => ({ ...server, connectAddress: null, members: [] }));
}
