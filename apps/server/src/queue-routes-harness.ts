import { setSystemTime } from "bun:test";

import {
	database,
	downCollections,
	postJson,
	queueTuning,
	realFetch,
	request,
	setSession,
	testEnv,
} from "./renown-routes-harness";
import type { FakeMongoDocument } from "./test-helpers/fake-mongo";

// The queue and lobby tests (queue-routes, queue-alchemy-routes,
// queue-slots-routes): five mercs with Steam, a game server heartbeat to seed
// and the Alchemy fleet with only its network replaced.

export const mercs = [
	{ id: "merc-1", name: "Example Merc 1", steamId: "76561198000000001" },
	{ id: "merc-2", name: "Example Merc 2", steamId: "76561198000000002" },
	// Each of these is used by one test that counts what a player did.
	{ id: "merc-3", name: "Example Merc 3", steamId: "76561198000000003" },
	{ id: "merc-4", name: "Example Merc 4", steamId: "76561198000000004" },
	{ id: "merc-5", name: "Example Merc 5", steamId: "76561198000000005" },
] as const;

export type QueueAnswer = {
	lobby: {
		playlists: {
			etaSeconds: number | null;
			fleet: string;
			openSlots: number;
			playlistId: string;
			pool?: number;
			queued: number;
			servers: number;
		}[];
	};
	ticket: {
		etaSeconds: number | null;
		match: {
			connectAddress: string;
			expiresAt: string;
			serverId: string;
		} | null;
		mercs: string[];
		playlistId: string;
		position: number;
		stage: string;
	} | null;
};

export function signIn(merc: (typeof mercs)[number]): void {
	setSession({ user: { id: merc.id, name: merc.name } });
}

export function heartbeat(fields: FakeMongoDocument = {}): FakeMongoDocument {
	return {
		connectAddress: "203.0.113.5:27015",
		label: "Example Missions",
		map: "mvm_mannworks",
		maxPlayers: 6,
		missionId: "",
		mode: "rift",
		players: 5,
		playlistId: "missions",
		sequence: 1,
		serverId: "teufort-01",
		status: "live",
		syncedAt: new Date(),
		...fields,
	};
}

export function seedServers(...servers: FakeMongoDocument[]): void {
	database.seed("renown_server_heartbeats", servers);
}

/** One call as the signed-in player: a look, or a POST when given a path. */
export async function queue(
	post?: "/api/renown/queue" | "/api/renown/queue/leave",
	body: unknown = {}
): Promise<{ data: QueueAnswer; response: Response }> {
	const response = await (post
		? postJson(post, body)
		: request("/api/renown/queue"));
	return { data: (await response.json()) as QueueAnswer, response };
}

export function playlist(data: QueueAnswer, id: string) {
	return data.lobby.playlists.find((entry) => entry.playlistId === id);
}

/** The reset before each "Queue and lobby" test. */
export function resetQueue(): void {
	database.clear();
	downCollections.clear();
	setSession(null);
	setSystemTime();
	// Every look is worked out afresh and nothing is rationed, except
	// where a test says otherwise.
	queueTuning.lobbyMs = 0;
	queueTuning.statusMs = 0;
	queueTuning.wakeAfterMs = 0;
	queueTuning.changesPerWindow = 1000;
	queueTuning.playerWakesPerHour = 1000;
	queueTuning.playerWakesPerDay = 1000;
	testEnv.RENOWN_FLEET_DAILY_WAKES = 1000;
	testEnv.RENOWN_FLEET = "off";
	testEnv.ALCHEMY_API_KEY = undefined;
	testEnv.ALCHEMY_API_URL = undefined;
	testEnv.RENOWN_FLEET_SERVERS = undefined;
	globalThis.fetch = realFetch;
	database.seed(
		"account",
		mercs.map((merc) => ({
			accountId: merc.steamId,
			providerId: "steam",
			userId: merc.id,
		}))
	);
}

const alchemyKey = "agc_example_key_0123456789";
let alchemyOrigins = 0;

/**
 * Turns the Alchemy fleet on with one sleeping server per pool, for Blitz
 * unless `pools` says otherwise. Only the network is replaced: the real
 * SDK makes the calls.
 */
export function alchemyFleet(
	options: { down?: boolean; pools?: string; wakeFails?: boolean } = {}
) {
	const calls: string[] = [];
	const statuses = new Map<string, string>();
	globalThis.fetch = (async (
		input: Request | string | URL,
		init?: RequestInit
	) => {
		const call =
			input instanceof Request
				? new Request(input, init)
				: new Request(String(input), init);
		const { host, pathname } = new URL(call.url);
		calls.push(`${call.method} ${host}${pathname}`);
		if (options.down) {
			throw new TypeError("fetch failed");
		}
		if (call.headers.get("authorization") !== `Bearer ${alchemyKey}`) {
			return Response.json(
				{ error: { code: "unauthorized", message: "No key" } },
				{ status: 401 }
			);
		}
		const [, id = ""] = /^\/api\/servers\/([^/]+)/.exec(pathname) ?? [];
		if (pathname.endsWith("/wake")) {
			statuses.set(id, "waking");
			// Alchemy failed half way, after the wake took effect.
			if (options.wakeFails) {
				return Response.json(
					{ error: { code: "internal", message: "Failed" } },
					{ status: 500 }
				);
			}
		}
		return Response.json({
			autoHibernate: { enabled: true, idleMinutes: 15 },
			id,
			name: `Renown ${id}`,
			slug: id,
			status: statuses.get(id) ?? "hibernated",
		});
	}) as typeof globalThis.fetch;
	// Each test gets its own Alchemy origin, so no answer of an earlier
	// test is reused.
	alchemyOrigins += 1;
	testEnv.RENOWN_FLEET = "alchemy";
	testEnv.ALCHEMY_API_KEY = alchemyKey;
	testEnv.ALCHEMY_API_URL = `https://alchemy-${alchemyOrigins}.example`;
	testEnv.RENOWN_FLEET_SERVERS = options.pools ?? "blitz=blitz-pool-1";
	return {
		calls,
		statuses,
		wakes: () => calls.filter((call) => call.endsWith("/wake")),
	};
}
