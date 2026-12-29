// The MvM stats that belong to one class's job (issue #63), as the plugin
// counts them (renown/class_stats.inc). They are ordinary MvM stats: the same
// sync, totals and boards as the rest (mvm-stats.ts). class-stats.ts has the
// table of which class shows which stats. This file has no imports with
// values, because mvm-stats.ts reads it while it loads.

import type { StatGroupId } from "./mvm-stats";

/** In the plugin's order (enum RenownMvmStat), after its other MvM stats. */
export const CLASS_STAT_KEYS = [
	"robotsMilked",
	"robotsJarated",
	"bannersDeployed",
	"alliesBuffed",
	"projectilesReflected",
	"robotsAirblasted",
	"headsCollected",
	"stickybombKills",
	"projectilesDestroyed",
	"minigunKills",
	"robotsSapped",
] as const;
export type ClassStatKey = (typeof CLASS_STAT_KEYS)[number];

/** Their catalog rows: id, label, group, unit, what counts it. */
// biome-ignore format: a table, one stat per row
export const CLASS_STAT_ROWS: readonly (readonly [ClassStatKey, string, StatGroupId, string, string])[] = [
	["robotsMilked", "Robots milked", "support", "robots", "Scout: a robot covered by Mad Milk (PlayerJarated)"],
	["robotsJarated", "Robots covered in Jarate", "support", "robots", "Sniper: a robot covered by Jarate (PlayerJarated)"],
	["bannersDeployed", "Banners deployed", "support", "banners", "deploy_buff_banner"],
	["alliesBuffed", "Allies buffed", "support", "allies", "player_buff, each ally once per banner"],
	["projectilesReflected", "Projectiles reflected", "combat", "projectiles", "object_deflected, a robot's projectile"],
	["robotsAirblasted", "Robots airblasted", "combat", "robots", "object_deflected, a robot pushed"],
	["headsCollected", "Heads collected", "combat", "heads", "player_death with an Eyelander or one of its reskins"],
	["stickybombKills", "Stickybomb kills", "combat", "kills", "player_death with a Demoman's stickybomb launcher"],
	["projectilesDestroyed", "Projectiles destroyed", "combat", "projectiles", "A rocket shot down by a Heavy's minigun (BreakModelRocketDud)"],
	["minigunKills", "Minigun kills", "combat", "kills", "player_death with a Heavy's minigun"],
	["robotsSapped", "Robots sapped", "combat", "robots", "A robot stopped or slowed by a Spy's sapper"],
];

export function isClassStatKey(value: unknown): value is ClassStatKey {
	return (
		typeof value === "string" &&
		(CLASS_STAT_KEYS as readonly string[]).includes(value)
	);
}
