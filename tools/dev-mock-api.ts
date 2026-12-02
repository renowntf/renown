// A stand-in for apps/server during web development. It needs no MongoDB and
// no secrets: every answer is example data built from @renown/game-data.
//
//   bun tools/dev-mock-api.ts                     signed out, three example servers
//                                                 (Missions and Blitz with open
//                                                 slots, Expeditions full)
//   MOCK_SIGNED_IN=1 bun tools/dev-mock-api.ts    signed in as an example merc
//   MOCK_EMPTY=1 bun tools/dev-mock-api.ts        no servers, no records
//   MOCK_DELAY_MS=800 bun tools/dev-mock-api.ts   slow answers
//   MOCK_TRADES=closed|blocked                    see tools/dev-mock-trades.ts
//   MOCK_PLAY=open                                play is open (default: sign-ups
//                                                 only, see dev-mock-enlistment.ts)
//   MOCK_PARTY=invited, MOCK_FRIENDS=private      see tools/dev-mock-party.ts
//   MOCK_TIMER=closed|empty                       see tools/dev-mock-timer.ts
//   MOCK_FLEET=off bun tools/dev-mock-api.ts      no servers started on demand
//   MOCK_WORKSHOP=1 bun tools/dev-mock-api.ts     the rotation runs the Steam
//                                                 Workshop maps of the catalog
//
// The queue is scripted: a signed-in merc who queues searches for 8 seconds,
// then a server "starts" for 20 seconds, then a slot is held for 5 minutes.
//
// Then run the web app with NEXT_PUBLIC_SERVER_URL=http://localhost:8787.

import type {
	LobbyState,
	PlaylistId,
	PortalBootstrap,
	PortalPersonal,
	QueueStatus,
	QueueTicket,
} from "../packages/game-data/src/index";
import {
	DEFAULT_ADMIN_CONFIG,
	DEFAULT_PROFILE,
	DEFAULT_PROGRESSION,
	cleanShowcase,
	DEFAULT_STATS,
	getPortalSnapshot,
	isPlaylistId,
	PLAYLIST_IDS,
	playlistById,
	WORKSHOP_MAPS,
	WORKSHOP_MISSIONS,
} from "../packages/game-data/src/index";
import { handleMockMatch } from "./dev-mock-debrief";
import { handleMockEnlistment, mockPlayOpen } from "./dev-mock-enlistment";
import { handleMockParty } from "./dev-mock-party";
import { handleMockTimer } from "./dev-mock-timer";
import { withMockStamps } from "./dev-mock-stamps";
import {
	handleMockTrades,
	mockTradeTokens,
	mockTradeUser,
} from "./dev-mock-trades";

const port = Number(process.env.MOCK_PORT ?? 8787);
let mockShowcase: string[] = [
	"coin:buster-control:3",
	"mastery:pyro:5",
	"robot:giant-deflector-heavy",
];
const signedIn = process.env.MOCK_SIGNED_IN === "1";
const empty = process.env.MOCK_EMPTY === "1";
const delayMs = Number(process.env.MOCK_DELAY_MS ?? 0);
const webOrigin = process.env.MOCK_WEB_ORIGIN ?? "http://localhost:3001";
const fleetOn = process.env.MOCK_FLEET !== "off";
// What an operator saves in Admin to put every Workshop map in the rotation.
const workshopConfig =
	process.env.MOCK_WORKSHOP === "1"
		? {
				enabledMapIds: WORKSHOP_MAPS.map((map) => map.id),
				enabledMissionIds: WORKSHOP_MISSIONS.map((mission) => mission.popfile),
				operation: {
					...DEFAULT_ADMIN_CONFIG.operation,
					rotationPool: "stock" as const,
				},
			}
		: undefined;

const SEARCH_MS = 8000;
const BOOT_MS = 20_000;
const HOLD_MS = 300_000;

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
	const snapshot = getPortalSnapshot(new Date(), workshopConfig);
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

function personal(userId: string): PortalPersonal {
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
			// Example numbers, so the achievement coins show every metal.
			assists: 1210,
			bombResets: 64,
			bossDamage: 640_000,
			buildingsDestroyed: 38,
			damageTaken: 812_000,
			giantsKilled: 520,
			headshots: 9,
			healing: 41_500,
			revives: 51,
			sentryBustersDestroyed: 1040,
			tanksDestroyed: 47,
			timePlayedSeconds: 162_000,
		},
		profile: {
			...DEFAULT_PROFILE,
			badges: ["Season 0 recruit"],
			displayName: "Example Merc",
			online: false,
			ownedSpellItems: ["spell-fireball"],
			spellShards: 96,
			spellTokens: ["fireball", "bats"],
			tokens: {
				"class:freelance:soldier": 12,
				"weapon:freelance:primary": 20,
				"weapon:mercenary:primary": 1,
			},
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

/** The example merc's place in the scripted queue. */
let queued: { joinedAt: number; playlistId: PlaylistId } | null = null;

function queueStatus(): QueueStatus {
	const now = Date.now();
	const waited = queued ? now - queued.joinedAt : 0;
	if (queued && waited >= SEARCH_MS + BOOT_MS + HOLD_MS) {
		queued = null;
	}
	const ready = queued !== null && waited >= SEARCH_MS + BOOT_MS;
	const starting = queued !== null && !ready && waited >= SEARCH_MS;
	const bootSeconds = Math.ceil((SEARCH_MS + BOOT_MS - waited) / 1000);

	const servers = bootstrap().snapshot.activity;
	const lobby: LobbyState = {
		generatedAt: new Date(now).toISOString(),
		playlists: PLAYLIST_IDS.map((playlistId) => {
			const live = servers.filter((server) => server.playlistId === playlistId);
			const mine = queued?.playlistId === playlistId;
			let fleet: LobbyState["playlists"][number]["fleet"] = "off";
			if (fleetOn) {
				fleet = mine && starting ? "starting" : "idle";
			}
			return {
				etaSeconds: mine && starting ? bootSeconds : null,
				fleet,
				openSlots: live.reduce(
					(total, server) => total + server.maxPlayers - server.players,
					0
				),
				playlistId,
				queued: mine && !ready ? 3 : 0,
				servers: live.length,
			};
		}),
	};
	if (!queued) {
		return { lobby, ticket: null };
	}
	let stage: QueueTicket["stage"] = "searching";
	if (ready) {
		stage = "ready";
	} else if (starting) {
		stage = "starting";
	}
	const index = PLAYLIST_IDS.indexOf(queued.playlistId);
	return {
		lobby,
		ticket: {
			etaSeconds: starting ? bootSeconds : null,
			joinedAt: new Date(queued.joinedAt).toISOString(),
			// 203.0.113.0/24 is a documentation range: Steam opens, nothing joins.
			match: ready
				? {
						connectAddress: `203.0.113.${20 + index}:27015`,
						expiresAt: new Date(
							queued.joinedAt + SEARCH_MS + BOOT_MS + HOLD_MS
						).toISOString(),
						label: `Example ${playlistById(queued.playlistId).label} | On demand`,
						serverId: `example-on-demand-${queued.playlistId}`,
					}
				: null,
			mercs: ready ? [] : ["Example Merc", "Example Medic", "Example Engie"],
			playlistId: queued.playlistId,
			position: ready ? 0 : 1,
			stage,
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
		const userId = mockTradeUser(request);
		const trades = await handleMockTrades(request, signedIn ? userId : null);
		if (trades) {
			return json(request, trades.body, trades.status);
		}
		const enlistment = await handleMockEnlistment(
			request,
			signedIn ? userId : null
		);
		if (enlistment) {
			return json(request, enlistment.body, enlistment.status);
		}
		const party = await handleMockParty(request, signedIn);
		if (party) {
			return json(request, party.body, party.status);
		}
		const timer = handleMockTimer(request, signedIn);
		if (timer) {
			return json(request, timer.body, timer.status);
		}
		const match = handleMockMatch(pathname, searchParams, signedIn);
		if (match) {
			return json(request, match.body, match.status);
		}
		if (pathname === "/api/renown/bootstrap") {
			return json(request, bootstrap());
		}
		// The profile showcase (see game-data showcase.ts): the example merc's
		// shelf, kept in memory; any other merc shows three example cases.
		if (pathname === "/api/renown/showcase") {
			if (!signedIn) {
				return json(request, { error: "Authentication required" }, 401);
			}
			if (request.method === "PUT") {
				const body = (await request.json().catch(() => null)) as {
					slots?: unknown[];
				} | null;
				mockShowcase = cleanShowcase(body?.slots ?? []);
			}
			return json(request, { slots: mockShowcase });
		}
		if (pathname.startsWith("/api/renown/showcase/player/")) {
			return json(request, {
				slots: [
					"coin:buster-control:3",
					"mastery:pyro:5",
					"robot:giant-deflector-heavy",
				],
			});
		}
		if (pathname === "/api/renown/me") {
			return signedIn
				? json(request, personal(userId))
				: json(request, { error: "Authentication required" }, 401);
		}
		if (pathname === "/api/renown/robots") {
			// Example robot log, in Engineering's shape: a few robots the
			// example merc met, one nameless giant and one boss.
			const at = "2026-11-20T19:42:00.000Z";
			const entry = (
				id: string,
				name: string,
				robotClass: string,
				seen: number,
				destroyed: number,
				firstMission: string,
				giant = false,
				boss = false
			) => ({
				boss,
				class: robotClass,
				destroyed,
				firstDestroyedAt: destroyed > 0 ? at : null,
				firstMission,
				firstSeenAt: at,
				giant,
				icon: "",
				id,
				lastSeenAt: at,
				missions: [firstMission],
				name,
				seen,
			});
			return json(
				request,
				signedIn
					? {
							robots: [
								entry(
									"captain-punch",
									"Captain Punch",
									"heavy",
									2,
									1,
									"mvm_bigrock_advanced2",
									true,
									true
								),
								entry("heavy", "Heavy", "heavy", 14, 11, "mvm_coaltown", true),
								entry(
									"giant-deflector-heavy",
									"Giant Deflector Heavy",
									"heavy",
									19,
									15,
									"mvm_mannworks_advanced",
									true
								),
								entry(
									"uber-medic",
									"Uber Medic",
									"medic",
									220,
									187,
									"mvm_decoy"
								),
								entry(
									"heavyweight-champ",
									"Heavyweight Champ",
									"heavy",
									410,
									377,
									"mvm_decoy_intermediate2"
								),
								entry(
									"bowman",
									"Bowman",
									"sniper",
									96,
									81,
									"mvm_decoy_intermediate"
								),
							],
							steamId: "76561198000000000",
							totals: {
								destroyed: 672,
								kindsDestroyed: 6,
								kindsSeen: 6,
								seen: 761,
							},
						}
					: {
							robots: [],
							steamId: null,
							totals: {
								destroyed: 0,
								kindsDestroyed: 0,
								kindsSeen: 0,
								seen: 0,
							},
						}
			);
		}
		if (pathname === "/api/renown/portal") {
			const data = bootstrap().snapshot;
			return json(
				request,
				signedIn
					? {
							...data,
							...personal(userId),
							missionContracts: withMockStamps(data.missionContracts),
							// Example class mastery: a Pyro Master, the rest on the way.
							classMastery: {
								demoman: { progress: 140, rank: 1 },
								engineer: { progress: 4, rank: 3 },
								heavy: { progress: 7, rank: 4 },
								medic: { progress: 9, rank: 1 },
								pyro: { progress: 0, rank: 5 },
								scout: { progress: 61, rank: 0 },
								soldier: { progress: 212, rank: 1 },
							},
						}
					: data
			);
		}
		if (pathname === "/api/renown/activity") {
			// As on the real API, a closed Renown names no address to join by.
			const servers = bootstrap().snapshot.activity;
			return json(request, {
				servers: mockPlayOpen
					? servers
					: servers.map((server) => ({ ...server, connectAddress: null })),
			});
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
				? json(request, personal(userId).profile)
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
		if (pathname === "/api/renown/lobby") {
			return json(request, queueStatus().lobby);
		}
		if (
			pathname === "/api/renown/queue" ||
			pathname === "/api/renown/queue/leave"
		) {
			if (!signedIn) {
				return json(request, { error: "Authentication required" }, 401);
			}
			if (pathname.endsWith("/leave")) {
				queued = null;
			} else if (request.method === "POST") {
				const body = (await request.json().catch(() => null)) as {
					playlistId?: unknown;
				} | null;
				if (!isPlaylistId(body?.playlistId)) {
					return json(request, { error: "Unknown playlist" }, 400);
				}
				if (queued?.playlistId !== body.playlistId) {
					queued = { joinedAt: Date.now(), playlistId: body.playlistId };
				}
			}
			return json(request, queueStatus());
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
