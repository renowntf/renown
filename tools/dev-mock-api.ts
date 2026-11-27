// A stand-in for apps/server during web development. It needs no MongoDB and
// no secrets: every answer is example data built from @renown/game-data.
//
//   bun tools/dev-mock-api.ts                     signed out, three example servers
//                                                 (Missions and Blitz with open
//                                                 slots, Expeditions full)
//   MOCK_SIGNED_IN=1 bun tools/dev-mock-api.ts    signed in as an example merc
//   MOCK_EMPTY=1 bun tools/dev-mock-api.ts        no servers, no records
//   MOCK_DELAY_MS=800 bun tools/dev-mock-api.ts   slow answers
//
// Then run the web app with NEXT_PUBLIC_SERVER_URL=http://localhost:8787.

import type {
	PortalBootstrap,
	PortalPersonal,
} from "../packages/game-data/src/index";
import {
	DEFAULT_PROFILE,
	DEFAULT_PROGRESSION,
	DEFAULT_STATS,
	getPortalSnapshot,
} from "../packages/game-data/src/index";

const port = Number(process.env.MOCK_PORT ?? 8787);
const signedIn = process.env.MOCK_SIGNED_IN === "1";
const empty = process.env.MOCK_EMPTY === "1";
const delayMs = Number(process.env.MOCK_DELAY_MS ?? 0);
const webOrigin = process.env.MOCK_WEB_ORIGIN ?? "http://localhost:3001";

const EXAMPLE_NAMES = [
	"Example Heavy",
	"Example Medic",
	"Example Engie",
	"Example Scout",
	"Example Demo",
	"Example Pyro",
	"Example Sniper",
	"Example Spy",
];

function bootstrap(): PortalBootstrap {
	const snapshot = getPortalSnapshot(new Date());
	if (empty) {
		return { generatedAt: new Date().toISOString(), snapshot };
	}
	const mission = snapshot.dailyMission;
	const expedition = snapshot.dailyExpeditions[0] ?? snapshot.today;
	const playlist = (id: string) =>
		snapshot.playlists.find((state) => state.playlist.id === id)?.current
			.entries[0];
	const missionEntry = playlist("missions");
	const blitzEntry = playlist("blitz");
	const expeditionEntry = playlist("expeditions");
	return {
		generatedAt: new Date().toISOString(),
		snapshot: {
			...snapshot,
			activity: [
				// Example servers only. 203.0.113.0/24 is a documentation range,
				// so PLAY opens Steam but never reaches a real game server.
				{
					connectAddress: "203.0.113.10:27015",
					id: "example-missions-chicago",
					label: "Example Missions | Chicago",
					mapId: missionEntry?.mapId ?? mission.map.id,
					maxPlayers: 6,
					members: EXAMPLE_NAMES.slice(0, 4).map((displayName) => ({
						displayName,
						status: "In game",
					})),
					mission: missionEntry?.title ?? mission.contract.title,
					mode: "rift",
					players: 4,
					playlistId: "missions",
					status: "live",
				},
				{
					connectAddress: "203.0.113.12:27015",
					id: "example-blitz-chicago",
					label: "Example Blitz | Chicago",
					mapId: blitzEntry?.mapId ?? mission.map.id,
					maxPlayers: 6,
					members: EXAMPLE_NAMES.slice(4, 6).map((displayName) => ({
						displayName,
						status: "In game",
					})),
					mission: blitzEntry?.title ?? "Blitz",
					mode: "rift",
					players: 2,
					playlistId: "blitz",
					status: "live",
				},
				{
					connectAddress: "203.0.113.11:27015",
					id: "example-expeditions-chicago",
					label: "Example Expeditions | Chicago",
					mapId: expeditionEntry?.mapId ?? expedition.map.id,
					maxPlayers: 6,
					members: [],
					mission: "Wave 14",
					mode: "expedition",
					players: 6,
					playlistId: "expeditions",
					status: "live",
				},
			],
			leaderboards: {
				career: EXAMPLE_NAMES.map((displayName, index) => ({
					displayName,
					rank: index + 1,
					unit: "level",
					value: 64 - index * 7,
				})),
				mission: EXAMPLE_NAMES.slice(0, 6).map((displayName, index) => ({
					displayName,
					mapId: mission.map.id,
					mode: "rift" as const,
					rank: index + 1,
					unit: "seconds",
					value: 742 + index * 61,
				})),
				season: EXAMPLE_NAMES.map((displayName, index) => ({
					displayName,
					rank: index + 1,
					unit: "level",
					value: 38 - index * 4,
				})),
				wave: EXAMPLE_NAMES.slice(0, 5).map((displayName, index) => ({
					displayName,
					mapId: expedition.map.id,
					mode: "expedition" as const,
					rank: index + 1,
					unit: "waves",
					value: 31 - index * 3,
				})),
			},
			recentRuns: EXAMPLE_NAMES.slice(0, 6).map((displayName, index) => ({
				completed: index % 3 !== 2,
				displayName,
				ducksEarned: 5 - (index % 4),
				durationSeconds: 780 + index * 95,
				id: `example-run-${index}`,
				mapId: index % 2 === 0 ? mission.map.id : expedition.map.id,
				mission: index % 2 === 0 ? mission.contract.title : "Expedition",
				mode: index % 2 === 0 ? ("rift" as const) : ("expedition" as const),
				serverLabel:
					index % 2 === 0 ? "missions-chicago" : "expeditions-chicago",
				stars: 5 - (index % 4),
				wave: index % 2 === 0 ? 8 : 12 + index,
				waveStars: [5, 4, 5, 3, 4, 5, 2, 5],
			})),
		},
	};
}

function personal(): PortalPersonal {
	return {
		defaultStats: {
			...DEFAULT_STATS,
			bestWave: 23,
			creditsCollected: 184_250,
			damage: 2_418_300,
			kills: 5120,
			missionsCompleted: 17,
			robotsKilled: 4890,
			wavesCleared: 212,
		},
		profile: {
			...DEFAULT_PROFILE,
			badges: ["Season 0 recruit"],
			displayName: "Example Merc",
			online: false,
			ownedSpellItems: ["spell-fireball"],
			spellShards: 96,
			spellTokens: ["fireball", "bats"],
		},
		progression: {
			...DEFAULT_PROGRESSION,
			bestWave: 23,
			careerLevel: 32,
			careerXp: 26_900,
			careerXpForLevel: 26_250,
			careerXpToNext: 27_500,
			duckPassLevel: 3,
			ducks: 41,
			missionsCompleted: 17,
			seasonLevel: 18,
			seasonPassLevel: 18,
			seasonXp: 13_100,
			seasonXpForLevel: 12_750,
			seasonXpToNext: 13_500,
			spellShards: 96,
		},
	};
}

function corsHeaders(request: Request): Record<string, string> {
	return {
		"Access-Control-Allow-Credentials": "true",
		"Access-Control-Allow-Headers": "Content-Type, Authorization",
		"Access-Control-Allow-Methods": "GET, POST, OPTIONS",
		"Access-Control-Allow-Origin": request.headers.get("origin") ?? webOrigin,
		Vary: "Origin",
	};
}

function json(request: Request, body: unknown, status = 200): Response {
	return new Response(JSON.stringify(body), {
		headers: { "Content-Type": "application/json", ...corsHeaders(request) },
		status,
	});
}

Bun.serve({
	async fetch(request) {
		if (delayMs > 0) {
			await new Promise((resolve) => setTimeout(resolve, delayMs));
		}
		if (request.method === "OPTIONS") {
			return new Response(null, { headers: corsHeaders(request), status: 204 });
		}
		const { pathname, searchParams } = new URL(request.url);
		if (pathname === "/api/renown/bootstrap") {
			return json(request, bootstrap());
		}
		if (pathname === "/api/renown/me") {
			return signedIn
				? json(request, personal())
				: json(request, { error: "Authentication required" }, 401);
		}
		if (pathname === "/api/renown/portal") {
			const data = bootstrap().snapshot;
			return json(request, signedIn ? { ...data, ...personal() } : data);
		}
		if (pathname === "/api/renown/activity") {
			return json(request, { servers: bootstrap().snapshot.activity });
		}
		if (pathname === "/api/renown/leaderboards") {
			const scope = searchParams.get("scope") ?? "season";
			const boards = bootstrap().snapshot.leaderboards;
			return json(request, {
				entries: boards[scope as keyof typeof boards] ?? [],
				scope,
			});
		}
		if (pathname === "/api/renown/profile") {
			return signedIn
				? json(request, personal().profile)
				: json(request, { error: "Authentication required" }, 401);
		}
		if (pathname === "/api/auth/get-session") {
			return json(
				request,
				signedIn
					? {
							session: {
								expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
								id: "example-session",
								userId: "example-user",
							},
							user: {
								email: "merc@example.com",
								id: "example-user",
								image: null,
								name: "Example Merc",
							},
						}
					: null
			);
		}
		if (pathname === "/health") {
			return json(request, { mock: true, ok: true });
		}
		return json(request, { error: "Not in the mock API" }, 404);
	},
	port,
});

console.log(
	`Renown mock API on http://localhost:${port} (${signedIn ? "signed in" : "signed out"}${empty ? ", empty" : ""})`
);
