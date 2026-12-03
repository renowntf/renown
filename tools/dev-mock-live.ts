// The live board in the mock API (see dev-mock-api.ts and the API's
// routes/live.ts). EXAMPLE DATA ONLY: a made-up match on a made-up server,
// so the live board, its squad pings and the server ping show without a
// real game server.
//
//   MOCK_LIVE=1   signed in: answer GET /api/renown/live with the example
//                 match. Otherwise the route is left to the rest of the mock.

import { type MockAnswer, ok, refuse } from "./dev-mock/answer";
import { MINUTE } from "./dev-mock/time";

const on = process.env.MOCK_LIVE === "1";
const startedAt = Date.now() - 14 * MINUTE;

const SQUAD = [
	{ classId: "soldier", damage: 48_210, name: "Example Soldier", ping: 38 },
	{ classId: "medic", damage: 6120, name: "Example Medic", ping: 74 },
	{ classId: "heavy", damage: 61_870, name: "Example Heavy", ping: 142 },
	{ classId: "engineer", damage: 33_400, name: "Example Engineer", ping: 211 },
	{ classId: "demoman", damage: 29_950, name: "Example Demoman", ping: 18 },
] as const;

export function handleMockLive(
	pathname: string,
	signedIn: boolean
): MockAnswer | null {
	if (!on || pathname !== "/api/renown/live") {
		return null;
	}
	if (!signedIn) {
		return refuse("Authentication required", 401);
	}
	return ok({
		match: {
			connectAddress: "203.0.113.10:27015",
			contracts: [],
			difficulty: "advanced",
			ducksEarned: 3,
			extraction: null,
			haul: 0,
			location: "sin",
			mapId: "mvm_decoy",
			maxPlayers: 6,
			missionTitle: "Disintegration",
			mode: "rift",
			phase: "wave",
			players: SQUAD.map((merc, index) => ({
				alive: index !== 3,
				avatarUrl: null,
				classId: merc.classId,
				credits: 2100 - index * 120,
				damage: merc.damage,
				displayName: merc.name,
				healing: merc.classId === "medic" ? 41_300 : 0,
				id: `example-${index}`,
				isYou: index === 0,
				ping: merc.ping,
				seasonLevel: 12 + index * 3,
				support: 900 + index * 210,
				tankDamage: merc.classId === "heavy" ? 18_400 : 2100,
			})),
			playlistId: "missions",
			robotsLeft: 23,
			robotsTotal: 64,
			serverId: "example-sg-01",
			serverLabel: "Example Missions | Singapore",
			startedAt: new Date(startedAt).toISOString(),
			updatedAt: new Date().toISOString(),
			wave: 4,
			waveStars: [5, 4, 5],
			waves: 7,
			xpEarned: 1240,
		},
	});
}
