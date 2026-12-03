// What a merc bought at the Mann vs. Machine Upgrade Station in their last
// run, per class, as the Loadout shows it under each weapon and on the Class
// upgrades card. The API sends it next to the TF2 loadout, as `lastRun` (see
// the proposed shape at the top of tools/dev-mock-loadout.ts). The plugin
// records it, so it is there even when the Steam backpack is private.
//
// Upgrades are named by TF2's own attribute names, as in the game's
// scripts/items/mvm_upgrades.txt ("damage bonus", "move speed bonus"), and
// drawn with the icon TF2's Upgrade Station shows for them (copied from
// materials/vgui into /assets/renown/upgrades).

import type { TfClassId } from "@renown/game-data";

/** The loadout positions an upgrade can sit on: the item it was bought for. */
export type UpgradeSlot =
	| "building"
	| "melee"
	| "pda"
	| "pda2"
	| "primary"
	| "secondary";

export const UPGRADE_SLOTS: readonly UpgradeSlot[] = [
	"primary",
	"secondary",
	"melee",
	"pda",
	"pda2",
	"building",
];

/** One bought upgrade: TF2's attribute name and how many times it was bought. */
export interface UpgradeBuy {
	id: string;
	level: number;
}

export interface ClassLastRun {
	/** When the run ended, ISO time; empty when the API did not say. */
	at: string;
	/** The mission's name, as the site shows it. */
	mission?: string;
	/** Item upgrades, by the TF2 loadout position of the item that holds them. */
	weapons: Partial<Record<UpgradeSlot, UpgradeBuy[]>>;
	/** Upgrades on the merc (resistances, speed, regen). */
	player: UpgradeBuy[];
}

export type LastRun = Partial<Record<TfClassId, ClassLastRun>>;

export const UPGRADE_ICON_URL = "/assets/renown/upgrades";

/**
 * Every MvM upgrade TF2 sells (canteen charges left out): its name on the
 * site, its Upgrade Station icon, and how many levels TF2 sells by default.
 * Renown's token tiers raise those caps, so a level can go past `max`.
 */
const UPGRADES: Readonly<
	Record<string, { icon: string; label: string; max: number }>
> = {
	// Item upgrades.
	"airblast pushback scale": {
		icon: "tf_soldier_crouch_rocket_jump",
		label: "Airblast force",
		max: 4,
	},
	"applies snare effect": {
		icon: "tf_sniper_jarate_extinguish",
		label: "Slow on hit",
		max: 1,
	},
	"armor piercing": {
		icon: "tf_get_turretkills",
		label: "Armor piercing",
		max: 4,
	},
	"attack projectiles": {
		icon: "tf_soldier_kill_sniper_while_dead",
		label: "Destroy projectiles",
		max: 2,
	},
	"bidirectional teleport": {
		icon: "upgrade_teleporter",
		label: "Two-way teleporters",
		max: 1,
	},
	"bleeding duration": {
		icon: "tf_sniper_kill_invis_spy",
		label: "Bleed on hit",
		max: 3,
	},
	"canteen specialist": {
		icon: "tf_medic_charge_blocker",
		label: "Canteen specialist",
		max: 3,
	},
	"charge recharge rate increased": {
		icon: "tf_demoman_charge_kill",
		label: "Charge recharge",
		max: 4,
	},
	"clip size bonus upgrade": {
		icon: "tf_scout_destroy_sentry_with_pistol",
		label: "Clip size",
		max: 4,
	},
	"clip size upgrade atomic": {
		icon: "tf_scout_destroy_sentry_with_pistol",
		label: "Clip size",
		max: 4,
	},
	"critboost on kill": {
		icon: "tf_soldier_kill_spy_killer",
		label: "Crits on kill",
		max: 2,
	},
	"damage bonus": {
		icon: "tf_demoman_kill_x_with_directpipe",
		label: "Damage",
		max: 4,
	},
	"damage force reduction": {
		icon: "tf_soldier_shoot_mult_crits",
		label: "Knockback resistance",
		max: 3,
	},
	"effect bar recharge rate increased": {
		icon: "tf_win_well_minimumtime",
		label: "Recharge rate",
		max: 4,
	},
	"engy building health bonus": {
		icon: "tf_engineer_repair_sentry_w_medic",
		label: "Building health",
		max: 3,
	},
	"engy dispenser radius increased": {
		icon: "tf_engineer_dispenser_heal_grind",
		label: "Dispenser range",
		max: 3,
	},
	"engy disposable sentries": {
		icon: "tf_engineer_freezecam_sentry",
		label: "Disposable sentry",
		max: 1,
	},
	"engy sentry fire rate increased": {
		icon: "tf_engineer_sentry_kill_lifetime_grind",
		label: "Sentry firing speed",
		max: 3,
	},
	explode_on_ignite: {
		icon: "tf_demoman_achieve_progress3",
		label: "Explode on ignite",
		max: 1,
	},
	"explosive sniper shot": {
		icon: "tf_demoman_kill_x_with_directpipe",
		label: "Explosive headshot",
		max: 3,
	},
	falling_impact_radius_stun: {
		icon: "tf_soldier_kill_airborne_with_direct_hit",
		label: "Landing stun",
		max: 1,
	},
	"faster reload rate": {
		icon: "tf_heavy_survive_crocket",
		label: "Reload speed",
		max: 3,
	},
	"fire rate bonus": {
		icon: "tf_scout_dodge_damage",
		label: "Firing speed",
		max: 4,
	},
	"generate rage on damage": {
		icon: "tf_scout_first_blood",
		label: "Knockback rage",
		max: 3,
	},
	"generate rage on heal": {
		icon: "tf_demoman_kill_x_defending",
		label: "Projectile shield",
		max: 2,
	},
	"heal on kill": {
		icon: "tf_medic_kill_healed_spy",
		label: "Health on kill",
		max: 4,
	},
	"healing mastery": {
		icon: "tf_heavy_heal_medikits",
		label: "Healing mastery",
		max: 4,
	},
	"increase buff duration": {
		icon: "tf_soldier_buff_teammates",
		label: "Buff duration",
		max: 2,
	},
	"mad milk syringes": {
		icon: "tf_scout_assist_medic",
		label: "Mad Milk syringes",
		max: 1,
	},
	"mark for death": {
		icon: "tf_scout_stun_scout_with_their_ball",
		label: "Mark for death",
		max: 1,
	},
	"maxammo grenades1 increased": {
		icon: "tf_heavy_assist_grind",
		label: "Ammo capacity",
		max: 6,
	},
	"maxammo metal increased": {
		icon: "upgrade_metalcapacity",
		label: "Metal capacity",
		max: 4,
	},
	"maxammo primary increased": {
		icon: "tf_heavy_assist_grind",
		label: "Primary ammo",
		max: 3,
	},
	"maxammo secondary increased": {
		icon: "tf_heavy_assist_grind",
		label: "Secondary ammo",
		max: 3,
	},
	"melee attack rate bonus": {
		icon: "upgrade_attackspeed",
		label: "Attack speed",
		max: 4,
	},
	mult_item_meter_charge_rate: {
		icon: "tf_win_well_minimumtime",
		label: "Recharge rate",
		max: 4,
	},
	"overheal expert": {
		icon: "tf_scout_assist_medic",
		label: "Overheal expert",
		max: 4,
	},
	"projectile penetration": {
		icon: "tf_sniper_headshot_post_invuln",
		label: "Projectile penetration",
		max: 1,
	},
	"projectile penetration heavy": {
		icon: "tf_sniper_headshot_post_invuln",
		label: "Bullet penetration",
		max: 3,
	},
	"Projectile speed increased": {
		icon: "tf_soldier_kill_airborne_target_while_airborne",
		label: "Projectile speed",
		max: 4,
	},
	"robo sapper": {
		icon: "tf_engineer_remove_sapper_long_dist",
		label: "Robo sapper",
		max: 3,
	},
	"rocket specialist": {
		icon: "tf_soldier_kill_airborne_target_while_airborne",
		label: "Rocket specialist",
		max: 4,
	},
	"SRifle Charge rate increased": {
		icon: "tf_sniper_kill_at_roundstart",
		label: "Charge rate",
		max: 4,
	},
	thermal_thruster_air_launch: {
		icon: "tf_maps_doomsday_solo_capture",
		label: "Mid-air launch",
		max: 1,
	},
	"uber duration bonus": {
		icon: "upgrade_medigun_duration",
		label: "ÜberCharge duration",
		max: 3,
	},
	"ubercharge rate bonus": {
		icon: "tf_medic_assist_demoman",
		label: "ÜberCharge rate",
		max: 4,
	},
	"weapon burn dmg increased": {
		icon: "tf_pyro_burn_spies_as_you",
		label: "Afterburn damage",
		max: 4,
	},
	"weapon burn time increased": {
		icon: "upgrade_burn_duration",
		label: "Afterburn duration",
		max: 4,
	},
	// Player upgrades.
	"dmg taken from blast reduced": {
		icon: "tf_demoman_kill_x_heavies_fullhp_onedet",
		label: "Blast resistance",
		max: 3,
	},
	"dmg taken from bullets reduced": {
		icon: "upgrade_resistance_bullet",
		label: "Bullet resistance",
		max: 3,
	},
	"dmg taken from crit reduced": {
		icon: "tf_soldier_shoot_mult_crits",
		label: "Crit resistance",
		max: 3,
	},
	"dmg taken from fire reduced": {
		icon: "upgrade_resistance_fire",
		label: "Fire resistance",
		max: 3,
	},
	"health regen": {
		icon: "tf_pyro_burn_medicpair",
		label: "Health regen",
		max: 5,
	},
	"increased jump height": {
		icon: "tf_scout_double_jumps",
		label: "Jump height",
		max: 3,
	},
	"metal regen": {
		icon: "tf_engineer_dispenser_extinguish",
		label: "Metal regen",
		max: 5,
	},
	"move speed bonus": {
		icon: "tf_scout_long_distance_runner",
		label: "Movement speed",
		max: 3,
	},
};

const LOWER = new Map(
	Object.entries(UPGRADES).map(([id, info]) => [id.toLowerCase(), info])
);

/** An upgrade's name, icon URL and default cap; unknown ids keep their name. */
export function upgradeInfo(id: string): {
	icon: string | undefined;
	label: string;
	max: number | undefined;
} {
	const info = LOWER.get(id.toLowerCase());
	if (!info) {
		const label = id.replace(/_/g, " ");
		return {
			icon: undefined,
			label: label.charAt(0).toUpperCase() + label.slice(1),
			max: undefined,
		};
	}
	return {
		icon: `${UPGRADE_ICON_URL}/${info.icon}.webp`,
		label: info.label,
		max: info.max,
	};
}

/** The hover text for one bought upgrade. */
export function upgradeTitle(buy: UpgradeBuy): string {
	const { label, max } = upgradeInfo(buy.id);
	if (max === undefined) {
		return `${label}, level ${buy.level}`;
	}
	return buy.level > max
		? `${label}, level ${buy.level}: past TF2's cap of ${max}, raised by Renown tokens`
		: `${label}, level ${buy.level} of ${max}`;
}

const CLASS_IDS = new Set<string>([
	"demoman",
	"engineer",
	"heavy",
	"medic",
	"pyro",
	"scout",
	"sniper",
	"soldier",
	"spy",
]);

const MAX_BUYS = 24;

function readBuys(raw: unknown): UpgradeBuy[] {
	if (!Array.isArray(raw)) {
		return [];
	}
	const byId = new Map<string, UpgradeBuy>();
	for (const entry of raw.slice(0, 64)) {
		if (!(entry && typeof entry === "object")) {
			continue;
		}
		const { id, level } = entry as Record<string, unknown>;
		if (typeof id !== "string" || !id.trim() || id.length > 64) {
			continue;
		}
		if (!(typeof level === "number" && Number.isInteger(level) && level >= 1)) {
			continue;
		}
		const key = id.trim().toLowerCase();
		const known = byId.get(key);
		// One entry per upgrade; a doubled one keeps its higher level.
		if (!known || known.level < level) {
			byId.set(key, { id: id.trim(), level: Math.min(level, 99) });
		}
	}
	return [...byId.values()].slice(0, MAX_BUYS);
}

function readClassRun(raw: unknown): ClassLastRun | null {
	if (!(raw && typeof raw === "object")) {
		return null;
	}
	const entry = raw as Record<string, unknown>;
	const at =
		typeof entry.at === "string" && Number.isFinite(Date.parse(entry.at))
			? entry.at
			: "";
	const mission =
		typeof entry.mission === "string" && entry.mission.trim()
			? entry.mission.trim().slice(0, 60)
			: undefined;
	const weapons: ClassLastRun["weapons"] = {};
	if (entry.weapons && typeof entry.weapons === "object") {
		const raw = entry.weapons as Record<string, unknown>;
		for (const slot of UPGRADE_SLOTS) {
			const buys = readBuys(raw[slot]);
			if (buys.length > 0) {
				weapons[slot] = buys;
			}
		}
	}
	const player = readBuys(entry.player);
	return { at, mission, player, weapons };
}

/**
 * Reads `lastRun` from a loadout answer (bare, or inside `{ loadout }`).
 * Anything malformed is left out. Null when the answer has no `lastRun`
 * at all (an API from before it); an empty object when no class has a run.
 */
export function parseLastRun(value: unknown): LastRun | null {
	if (!(value && typeof value === "object")) {
		return null;
	}
	const out: LastRun = {};
	const root = value as Record<string, unknown>;
	const inner =
		root.loadout && typeof root.loadout === "object"
			? (root.loadout as Record<string, unknown>)
			: null;
	const raw = root.lastRun ?? inner?.lastRun;
	if (!(raw && typeof raw === "object")) {
		return null;
	}
	for (const [classId, entry] of Object.entries(raw)) {
		if (!CLASS_IDS.has(classId)) {
			continue;
		}
		const run = readClassRun(entry);
		if (run) {
			out[classId as TfClassId] = run;
		}
	}
	return out;
}
