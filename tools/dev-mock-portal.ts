// The portal's own answers in the mock API (see dev-mock-api.ts): the
// bootstrap snapshot with example servers, boards and runs, and the
// /me, /portal, /activity, /leaderboards, /profile, session and health
// answers built on it. EXAMPLE DATA ONLY.
//
//   MOCK_EMPTY=1      no servers, no records
//   MOCK_WORKSHOP=1   the rotation runs the Steam Workshop maps of the catalog

import type {
	LeaderboardEntry,
	PortalBootstrap,
} from "../packages/game-data/src/index";
import {
	DEFAULT_ADMIN_CONFIG,
	getPortalSnapshot,
	WORKSHOP_MAPS,
	WORKSHOP_MISSIONS,
	withHolidayContracts,
	withoutContractProgress,
	withReportedProgress,
} from "../packages/game-data/src/index";
import { type MockAnswer, ok, refuse } from "./dev-mock/answer";
import { DAY } from "./dev-mock/time";
import { mockPlayOpen } from "./dev-mock-enlistment";
import {
	EXAMPLE_CLASS_MASTERY,
	EXAMPLE_NAMES,
	exampleClassOf,
	personal,
	podiumMerc,
} from "./dev-mock-examples";
import { expeditionExampleServers } from "./dev-mock-expeditions";
import { objectiveExampleServers } from "./dev-mock-objective";
import { mockInRegion } from "./dev-mock-regions";
import { withMockStamps } from "./dev-mock-stamps";

const empty = process.env.MOCK_EMPTY === "1";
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

function bootstrap(): PortalBootstrap {
	const resolved = getPortalSnapshot(new Date(), workshopConfig);
	// The API adds the holiday's contracts to the season board while its theme
	// is on (apps/server/src/smissmas-store.ts); the mock keys it to the theme.
	// As on the API, the shared copy has no progress field on any contract.
	const snapshot = withoutContractProgress({
		...resolved,
		seasonContracts: [
			...withHolidayContracts(
				resolved.seasonContracts,
				resolved.seasonalTheme.id,
				resolved.season.id
			),
		],
	});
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
				...expeditionExampleServers([
					expeditionEntry?.mapId ?? expedition.map.id,
					"mvm_bigrock",
					"cp_badlands",
				]),
				...objectiveExampleServers(snapshot),
			],
			leaderboards: {
				career: EXAMPLE_NAMES.map((displayName, index) => ({
					...podiumMerc(index, displayName),
					displayName,
					rank: index + 1,
					unit: "level",
					value: 64 - index * 7,
				})),
				mission: EXAMPLE_NAMES.slice(0, 6).map((displayName, index) => ({
					...podiumMerc(index, displayName),
					displayName,
					mapId: mission.map.id,
					mode: "rift" as const,
					rank: index + 1,
					unit: "seconds",
					value: 742 + index * 61,
				})),
				season: EXAMPLE_NAMES.map((displayName, index) => ({
					...podiumMerc(index, displayName),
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

/** The example servers, for the queue mock (dev-mock-queue.ts). */
export function exampleServers() {
	return bootstrap().snapshot.activity;
}

function portalAnswer(signedIn: boolean) {
	const shared = bootstrap().snapshot;
	// The example merc's contracts follow the API's zero rule: 0 on every
	// contract (withReportedProgress of an answer with no counts), then the
	// example clears below. A visitor's answer has no progress field.
	const data = withReportedProgress(shared);
	return signedIn
		? {
				...data,
				...personal(),
				// Example clears, a few of them in this rotation (Play marks them).
				missionContracts: withMockStamps(data.missionContracts, data.playlists),
				classMastery: EXAMPLE_CLASS_MASTERY,
			}
		: shared;
}

function leaderboardAnswer(scope: string, region: string | null) {
	const boards = bootstrap().snapshot.leaderboards;
	const rows: readonly LeaderboardEntry[] =
		boards[scope as keyof typeof boards] ?? [];
	// Example ids and classes, so the podium stands real mercs.
	return {
		entries: rows
			.map((row) => ({
				...row,
				steamId: `7656119800000${String(1000 + row.rank)}`,
			}))
			.filter((row) => mockInRegion(row.steamId, region))
			.map((row, index) => ({
				...row,
				classId: index < 3 ? exampleClassOf(row.displayName) : undefined,
				rank: index + 1,
			})),
		scope,
	};
}

function sessionAnswer(signedIn: boolean) {
	return signedIn
		? {
				session: {
					expiresAt: new Date(Date.now() + DAY).toISOString(),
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
		: null;
}

/** Answers one of the portal's own paths, or null for another one. */
export function handleMockPortal(url: URL, signedIn: boolean): MockAnswer | null {
	const signedInOnly = (answer: () => unknown) =>
		signedIn ? ok(answer()) : refuse("Authentication required", 401);
	switch (url.pathname) {
		case "/api/renown/bootstrap":
			return ok(bootstrap());
		case "/api/renown/me":
			return signedInOnly(personal);
		case "/api/renown/portal":
			return ok(portalAnswer(signedIn));
		case "/api/renown/activity": {
			// As on the real API, a closed Renown names no address to join by.
			const servers = exampleServers();
			return ok({
				servers: mockPlayOpen
					? servers
					: servers.map((server) => ({ ...server, connectAddress: null })),
			});
		}
		case "/api/renown/leaderboards":
			return ok(
				leaderboardAnswer(
					url.searchParams.get("scope") ?? "season",
					url.searchParams.get("region")
				)
			);
		case "/api/renown/profile":
			return signedInOnly(() => personal().profile);
		case "/api/auth/get-session":
			return ok(sessionAnswer(signedIn));
		case "/health":
			return ok({ mock: true, ok: true });
		default:
			return null;
	}
}
