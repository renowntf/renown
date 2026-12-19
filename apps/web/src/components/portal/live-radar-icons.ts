// The icons the live radar's markers wear: TF2's own scoreboard icons
// (materials/hud/leaderboard_class_<icon>, exported to /assets/renown/robots
// by tools/robot-icons.py). A merc wears its class's icon. A robot wears the
// icon its mission gives it (the popfile's ClassIcon, which the game server
// reads off the robot): a Heavy with the Gloves of Running Urgently shows the
// gloves, a Sentry Buster shows the buster, as on the game's wave bar. The
// marker shows the robot's own head instead when its mission tells which
// robot it is (robotHeadOnWave in game-data).
//
// Community missions bring icons of their own that the site has no picture
// of. Their names add to a TF2 icon's name ("soldier_buff_package"), so such
// a robot wears the nearest TF2 icon, and last its class.

import type { TfClassId } from "@renown/game-data";

/** Every icon with a picture in /assets/renown/robots
 * (live-radar-icons.test.ts checks the files). */
export const RADAR_ICONS: ReadonlySet<string> = new Set([
	"demo",
	"demo_bomber",
	"demo_burst",
	"demo_burst_crit",
	"demo_burst_giant",
	"demo_giant",
	"demoknight",
	"demoknight_giant",
	"demoknight_samurai",
	"engineer",
	"heavy",
	"heavy_champ",
	"heavy_chief",
	"heavy_crit",
	"heavy_deflector",
	"heavy_deflector_healonkill_crit",
	"heavy_giant",
	"heavy_gru",
	"heavy_heater_giant",
	"heavy_mittens",
	"heavy_shotgun",
	"heavy_shotgun_giant",
	"heavy_steelfist",
	"medic",
	"medic_giant",
	"medic_uber",
	"pyro",
	"pyro_flare",
	"pyro_flare_giant",
	"pyro_giant",
	"scout",
	"scout_bonk",
	"scout_bonk_giant",
	"scout_fan",
	"scout_fan_giant",
	"scout_giant_fast",
	"scout_jumping_g",
	"scout_shortstop",
	"scout_stun",
	"scout_stun_armored",
	"scout_stun_giant",
	"scout_stun_giant_armored",
	"sentry_buster",
	"sniper",
	"sniper_bow",
	"sniper_sydneysleeper",
	"soldier",
	"soldier_backup",
	"soldier_backup_giant",
	"soldier_barrage",
	"soldier_blackbox",
	"soldier_blackbox_giant",
	"soldier_buff",
	"soldier_buff_giant",
	"soldier_burstfire",
	"soldier_conch",
	"soldier_conch_giant",
	"soldier_crit",
	"soldier_giant",
	"soldier_libertylauncher",
	"soldier_libertylauncher_giant",
	"soldier_major_crits",
	"soldier_sergeant_crits",
	"soldier_spammer",
	"soldier_spammer_crit",
	"special_blimp",
	"spy",
	"tank",
	"teleporter",
]);

/** A class's own icon: TF2 names the Demoman's "demo". */
const CLASS_ICONS: Readonly<Record<TfClassId, string>> = {
	demoman: "demo",
	engineer: "engineer",
	heavy: "heavy",
	medic: "medic",
	pyro: "pyro",
	scout: "scout",
	sniper: "sniper",
	soldier: "soldier",
	spy: "spy",
};

/** The picture of a name, or of its giant: a giant wears the giant's when
 * there is one, and a name that only the giant has a picture of wears that. */
function pictureOf(name: string, giant: boolean): string | null {
	const big = `${name}_giant`;
	if (giant && RADAR_ICONS.has(big)) {
		return big;
	}
	if (RADAR_ICONS.has(name)) {
		return name;
	}
	return RADAR_ICONS.has(big) ? big : null;
}

/**
 * The icon a robot wears on the radar, as a file name without ".png": its
 * own when the site has it, else the nearest one its name starts with, else
 * its class's. Null when nothing is known about the robot.
 */
export function radarRobotIcon(
	icon: string | null | undefined,
	classId: TfClassId | null,
	giant: boolean
): string | null {
	if (icon && RADAR_ICONS.has(icon)) {
		return icon;
	}
	const words = (icon ?? "").split("_").filter(Boolean);
	for (let count = words.length; count > 0; count -= 1) {
		const found = pictureOf(words.slice(0, count).join("_"), giant);
		if (found) {
			return found;
		}
	}
	return classId ? pictureOf(CLASS_ICONS[classId], giant) : null;
}

/** The icon a merc wears: its class on the scoreboard. */
export function radarClassIcon(classId: TfClassId | null): string | null {
	return classId ? CLASS_ICONS[classId] : null;
}

/** Where an icon's picture is. */
export function radarIconUrl(icon: string): string {
	return `/assets/renown/robots/${icon}.png`;
}
