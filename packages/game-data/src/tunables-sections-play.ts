// The admin tunables of the XP for play (kills, assists and time, paid by the
// plugin's renown/play_xp.inc) and of the Elite XP (elite-xp.ts, paid by the
// API). The defaults of play are the plugin's shipped cvars. Listed in order
// in tunables-sections.ts.

import { ELITE_XP, ELITE_XP_MAX } from "./elite-xp";
import { decimal, int } from "./lib/tunable-fields";
import type { TunableSection } from "./tunables-fields";

/** XP for play (renowntf/renown#156). `time` is for each 5 minutes. */
export const PLAY_XP = {
	afkShare: 20,
	giantAssist: 3,
	giantKill: 15,
	playerAssist: 15,
	playerKill: 30,
	robotAssist: 0.1625,
	robotKill: 0.325,
	time: 85,
} as const;

export const PLAY_XP_SECTION: TunableSection = {
	fields: [
		decimal(
			"robotKill",
			"XP for a robot kill",
			PLAY_XP.robotKill,
			0,
			100,
			"Parts of an XP are carried until they make a whole one."
		),
		decimal(
			"robotAssist",
			"XP for a robot assist",
			PLAY_XP.robotAssist,
			0,
			100
		),
		decimal("giantKill", "XP for a giant kill", PLAY_XP.giantKill, 0, 500),
		decimal(
			"giantAssist",
			"XP for a giant assist",
			PLAY_XP.giantAssist,
			0,
			500
		),
		decimal(
			"playerKill",
			"XP for a kill on a player",
			PLAY_XP.playerKill,
			0,
			500,
			"A player who is AFK pays nothing."
		),
		decimal(
			"playerAssist",
			"XP for an assist on a player",
			PLAY_XP.playerAssist,
			0,
			500
		),
		decimal("time", "XP for 5 minutes of play", PLAY_XP.time, 0, 2000),
		decimal(
			"afkShare",
			"Percent of the time XP while AFK",
			PLAY_XP.afkShare,
			0,
			100
		),
		decimal(
			"elitePerSecond",
			"Elite XP for each second faster than five stars",
			ELITE_XP.perSecond,
			0,
			100,
			"For timed runs that count for records."
		),
		int(
			"eliteLimit",
			"Most Elite XP for one run",
			ELITE_XP.limit,
			0,
			ELITE_XP_MAX,
			{ unit: "xp" }
		),
	],
	group: "progression",
	id: "playXp",
	label: "XP for play and Elite XP",
	plugin: true,
	public: true,
};
