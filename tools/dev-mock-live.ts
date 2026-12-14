// The live board in the mock API (see dev-mock-api.ts and the API's
// routes/live.ts). EXAMPLE DATA ONLY: a made-up match on a made-up server,
// so the live board, its radar, its squad pings, its full scoreboard and
// the server ping show without a real game server. The example mercs wear
// TF2's own boss portraits where a player would wear a Steam picture, one
// has none, and a defender bot stands with them, so each kind of radar
// marker shows.
//
//   MOCK_LIVE=1   signed in: answer GET /api/renown/live with the example
//                 match. Otherwise the route is left to the rest of the mock.

import { type MockAnswer, ok, refuse } from "./dev-mock/answer";
import { MINUTE } from "./dev-mock/time";

const on = process.env.MOCK_LIVE === "1";
const startedAt = Date.now() - 14 * MINUTE;

const BOSSES = "/assets/renown/bosses";
const SQUAD = [
	{
		avatarUrl: `${BOSSES}/merasmus.png`,
		classId: "soldier",
		damage: 48_210,
		health: [200, 200],
		kad: [58, 6, 2],
		name: "Example Soldier",
		ping: 38,
		score: 96,
	},
	{
		avatarUrl: `${BOSSES}/monoculus.png`,
		classId: "medic",
		damage: 6120,
		health: [98, 150],
		kad: [4, 41, 1],
		name: "Example Medic",
		ping: 74,
		score: 88,
	},
	{
		avatarUrl: `${BOSSES}/horsemann.png`,
		classId: "heavy",
		damage: 61_870,
		health: [450, 300],
		kad: [71, 9, 3],
		name: "Example Heavy",
		ping: 142,
		score: 121,
	},
	{
		avatarUrl: `${BOSSES}/skeleton_king.png`,
		classId: "engineer",
		damage: 33_400,
		health: [0, 125],
		kad: [39, 12, 4],
		name: "Example Engineer",
		ping: 211,
		score: 74,
	},
	{
		avatarUrl: null,
		classId: "demoman",
		damage: 29_950,
		health: [41, 175],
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
/** A defender bot beside the squad: on the radar, not on the scoreboard. */
const BOT = { classId: "sniper", x: 420, y: -620, yaw: 110 } as const;
/** Each robot: class, giant, wave icon, x, y, health, most health. */
const ROBOTS = [
	["heavy", true, "heavy_deflector", -90, 760, 3180, 5000],
	["scout", false, "scout_bonk", -260, 560, 125, 125],
	["scout", false, "scout", 60, 520, 64, 125],
	["soldier", false, "soldier_buff", -140, 1050, 200, 200],
	["soldier", false, "soldier", 120, 1180, 151, 200],
	["pyro", false, "pyro_flare", -420, 900, 175, 175],
	["demoman", false, "demoknight", 380, 420, 38, 200],
	["sniper", false, "sniper_bow", -60, 1900, 125, 125],
	["heavy", false, "heavy_gru", 240, 880, 300, 300],
	["demoman", false, "sentry_buster", -560, 380, 2500, 2500],
	["medic", false, "medic_uber", -30, 900, 150, 150],
	["soldier", true, "soldier_spammer", 330, 1420, 3800, 3800],
] as const;

function radar() {
	return {
		at: new Date().toISOString(),
		bomb: { carrierId: "robot-0", x: -90, y: 760 },
		hatch: { x: -130, y: -1780 },
		mapId: "mvm_decoy",
		players: [
			...MERCS.map((spot, index) => ({
				...spot,
				alive: index !== 3,
				classId: SQUAD[index]?.classId ?? null,
				health: SQUAD[index]?.health[0],
				id: `example-${index}`,
				maxHealth: SQUAD[index]?.health[1],
				team: "red",
			})),
			{
				...BOT,
				alive: true,
				bot: true,
				health: 125,
				id: "example-bot",
				maxHealth: 125,
				team: "red",
			},
		],
		robots: ROBOTS.map(
			([classId, giant, icon, x, y, health, maxHealth], index) => ({
				classId,
				giant,
				health,
				icon,
				id: `robot-${index}`,
				maxHealth,
				x,
				y,
				yaw: 270,
			})
		),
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
				avatarUrl: merc.avatarUrl,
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
