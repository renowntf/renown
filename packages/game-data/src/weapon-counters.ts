// What the game server counts per merc and weapon (renown/weapons.inc), and
// how the API cleans and adds up its reports.

/**
 * What the plugin counts per merc and weapon. "With" counts go to the
 * weapon that dealt the blow; "worn" counts go to every weapon in the
 * merc's loadout, so a banner, a shield or a Sandvich can be mastered too.
 */
export const WEAPON_COUNTERS = [
	/** Robots destroyed with it (the killing blow). */
	"kills",
	/** Giant robots destroyed with it. */
	"giants",
	/** Robots destroyed with a critical or mini-critical hit from it. */
	"crits",
	/** Robots destroyed with a headshot from it. */
	"headshots",
	/** Robots backstabbed with it. */
	"backstabs",
	/** Sentry Busters destroyed with it before they blow. */
	"busters",
	/** Damage dealt to Tanks with it. */
	"tankDamage",
	/** Robots the merc destroyed, with anything, while it was in the loadout. */
	"worn",
	/** Giant robots the merc destroyed while it was in the loadout. */
	"wornGiants",
	/** Health healed while it was the active weapon. */
	"healing",
	/** ÜberCharges deployed with it, or banners blown. */
	"charges",
	/** Missions cleared with it in the loadout. */
	"clears",
] as const;

export type WeaponCounter = (typeof WEAPON_COUNTERS)[number];

export type WeaponCounts = Readonly<Partial<Record<WeaponCounter, number>>>;

/**
 * The most one report may add per weapon and counter. A report covers one
 * merc's play since the last one (a few minutes, at most one mission), so a
 * larger number is a broken or lying server; the API cuts it down.
 */
export const WEAPON_REPORT_CAPS: Readonly<Record<WeaponCounter, number>> = {
	backstabs: 500,
	busters: 60,
	charges: 120,
	clears: 3,
	crits: 1500,
	giants: 300,
	headshots: 1500,
	healing: 400_000,
	kills: 1500,
	tankDamage: 1_000_000,
	worn: 2000,
	wornGiants: 300,
};

/** Most weapons one merc's report may carry; the rest are dropped. */
export const WEAPON_REPORT_MAX_WEAPONS = 24;

/** Cleans one report's counts: whole numbers, 0 to the cap, unknown keys gone. */
export function clampWeaponCounts(counts: unknown): WeaponCounts {
	const out: Partial<Record<WeaponCounter, number>> = {};
	if (typeof counts !== "object" || counts === null) {
		return out;
	}
	for (const counter of WEAPON_COUNTERS) {
		const raw = (counts as Record<string, unknown>)[counter];
		if (typeof raw !== "number" || !Number.isFinite(raw) || raw <= 0) {
			continue;
		}
		out[counter] = Math.min(WEAPON_REPORT_CAPS[counter], Math.floor(raw));
	}
	return out;
}

/** Adds two sets of counts. */
export function addWeaponCounts(
	a: WeaponCounts,
	b: WeaponCounts
): WeaponCounts {
	const out: Partial<Record<WeaponCounter, number>> = { ...a };
	for (const counter of WEAPON_COUNTERS) {
		const value = (a[counter] ?? 0) + (b[counter] ?? 0);
		if (value > 0) {
			out[counter] = value;
		}
	}
	return out;
}
