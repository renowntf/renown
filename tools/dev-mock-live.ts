// The live board in the mock API (see dev-mock-api.ts and the API's
// routes/live.ts). EXAMPLE DATA ONLY: a made-up match on a made-up server,
// so the live board, its radar, its squad pings, its full scoreboard and
// the server ping show without a real game server.
//
//   MOCK_LIVE=1   signed in: answer GET /api/renown/live with the example
//                 match. Otherwise the route is left to the rest of the mock.

import { type MockAnswer, ok, refuse } from "./dev-mock/answer";
import { MINUTE } from "./dev-mock/time";

const on = process.env.MOCK_LIVE === "1";
const startedAt = Date.now() - 14 * MINUTE;

const SQUAD = [
	{
		classId: "soldier",
		damage: 48_210,
		kad: [58, 6, 2],
		name: "Example Soldier",
		ping: 38,
		score: 96,
	},
	{
		classId: "medic",
		damage: 6120,
		kad: [4, 41, 1],
		name: "Example Medic",
		ping: 74,
		score: 88,
	},
	{
		classId: "heavy",
		damage: 61_870,
		kad: [71, 9, 3],
		name: "Example Heavy",
		ping: 142,
		score: 121,
	},
	{
		classId: "engineer",
		damage: 33_400,
		kad: [39, 12, 4],
		name: "Example Engineer",
		ping: 211,
		score: 74,
	},
	{
		classId: "demoman",
		damage: 29_950,
		kad: [33, 7, 1],
		name: "Example Demoman",
		ping: 18,
		score: 61,
	},
] as const;

/** Where the example match stands on mvm_decoy, in HU: the squad holding
 * the yard, a push with a giant and the bomb coming down the middle, and a
 * Tank behind it. */
const MERCS = [
	{ x: -200, y: -300, yaw: 95 },
	{ x: -300, y: -450, yaw: 80 },
	{ x: 30, y: -990, yaw: 100 },
	{ x: 700, y: -1440, yaw: 150 },
	{ x: -770, y: 150, yaw: 40 },
] as const;
const ROBOTS = [
	{ classId: "heavy", giant: true, icon: "heavy_deflector", x: -90, y: 760 },
	{ classId: "scout", giant: false, icon: "scout_bonk", x: -260, y: 560 },
	{ classId: "scout", giant: false, icon: "scout", x: 60, y: 520 },
	{ classId: "soldier", giant: false, icon: "soldier_buff", x: -140, y: 1050 },
	{ classId: "soldier", giant: false, icon: "soldier", x: 120, y: 1180 },
	{ classId: "pyro", giant: false, icon: "pyro_flare", x: -420, y: 900 },
	{ classId: "demoman", giant: false, icon: "demoknight", x: 380, y: 420 },
	{ classId: "sniper", giant: false, icon: "sniper_bow", x: -60, y: 1900 },
	{ classId: "heavy", giant: false, icon: "heavy_gru", x: 240, y: 880 },
	{ classId: "demoman", giant: false, icon: "sentry_buster", x: -560, y: 380 },
	{ classId: "medic", giant: false, icon: "medic_uber", x: -30, y: 900 },
	{ classId: "soldier", giant: true, icon: "soldier_spammer", x: 330, y: 1420 },
] as const;

function radar() {
	return {
		at: new Date().toISOString(),
		bomb: { carrierId: "robot-0", x: -90, y: 760 },
		hatch: { x: -130, y: -1780 },
		mapId: "mvm_decoy",
		players: MERCS.map((spot, index) => ({
			...spot,
			alive: index !== 3,
			classId: SQUAD[index]?.classId ?? null,
			id: `example-${index}`,
			team: "red",
		})),
		robots: ROBOTS.map((robot, index) => ({
			...robot,
			id: `robot-${index}`,
			yaw: 270,
		})),
		tanks: [{ health: 0.62, id: "tank-0", x: -90, y: 1500 }],
		wave: 4,
	};
}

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
				assists: merc.kad[1],
				avatarUrl: null,
				bot: false,
				classId: merc.classId,
				credits: 2100 - index * 120,
				damage: merc.damage,
				deaths: merc.kad[2],
				displayName: merc.name,
				healing: merc.classId === "medic" ? 41_300 : 0,
				id: `example-${index}`,
				isYou: index === 0,
				kills: merc.kad[0],
				ping: merc.ping,
				score: merc.score,
				seasonLevel: 12 + index * 3,
				support: 900 + index * 210,
				tankDamage: merc.classId === "heavy" ? 18_400 : 2100,
			})),
			playlistId: "missions",
			radar: radar(),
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
