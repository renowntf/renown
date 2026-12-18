/**
 * Charged robots, as the plugin rolls them (renown/charge.inc, chaos.inc and
 * the tables in common.inc). In Expeditions only, a robot can arrive
 * Overcharged, Australium or Cursed: bigger, tougher, harder hitting and
 * better paid. Sentry Busters and bosses never do. They replace the old robot
 * grades (BOT_TIERS, kept for old clients). Combat for robots only: nothing
 * here is sold.
 */
export type RobotChargeClass =
	| "stock"
	| "overcharged"
	| "megacharged"
	| "chaos";

export interface RobotChargeClassDefinition {
	/**
	 * Australium bars in the crystal it drops, for the first merc to pick it
	 * up. The API pays BAR_EARNINGS.chaosCrystal; a test keeps the two equal.
	 */
	bars: number;
	/** Tint colour, the same as the plugin's (g_TierColors in common.inc). */
	color: string;
	/** Damage it deals to mercs, times this (a giant at most 1.5x). */
	damageMultiplier: number;
	/** Shots per second, times this (needs tf2attributes). */
	fireRateMultiplier: number;
	/** Chance in 100 of a second roll for its head, on top of the roll its
	 * size gets (headDropChance in robot-heads.ts). */
	headChance: number;
	/** Health, times this (a giant at most 3x). */
	healthMultiplier: number;
	id: RobotChargeClass;
	label: string;
	/** Move speed, times this (needs tf2attributes). */
	moveMultiplier: number;
	/** Size, times this (at most 1.9x, a giant 2.2x). */
	scale: number;
	/** Percent of the charged robots that roll this class; 0 for stock. */
	share: number;
	/** Chance in 100 that it drops a token. */
	tokenChance: number;
	/** The token tier it drops. */
	tokenTier: "freelance" | "mercenary" | "commando" | "elite";
	/** XP to the merc who destroys it (half to the assister). */
	xp: number;
}

export const ROBOT_CHARGE_CLASSES = [
	{
		bars: 0,
		color: "#b0c3d9",
		damageMultiplier: 1,
		fireRateMultiplier: 1,
		headChance: 0,
		healthMultiplier: 1,
		id: "stock",
		label: "Stock",
		moveMultiplier: 1,
		scale: 1,
		share: 0,
		tokenChance: 14,
		tokenTier: "freelance",
		xp: 0,
	},
	{
		bars: 0,
		color: "#5e98d9",
		damageMultiplier: 1.3,
		fireRateMultiplier: 1.1,
		headChance: 20,
		healthMultiplier: 2,
		id: "overcharged",
		label: "Overcharged",
		moveMultiplier: 1,
		scale: 1.3,
		share: 85,
		tokenChance: 40,
		tokenTier: "mercenary",
		xp: 25,
	},
	{
		bars: 0,
		color: "#ffd700",
		damageMultiplier: 1.75,
		fireRateMultiplier: 1.3,
		headChance: 70,
		healthMultiplier: 4.5,
		id: "megacharged",
		label: "Australium",
		moveMultiplier: 1.15,
		scale: 1.65,
		share: 12,
		tokenChance: 100,
		tokenTier: "commando",
		xp: 150,
	},
	{
		bars: 2,
		color: "#8650ac",
		damageMultiplier: 1.75,
		fireRateMultiplier: 1.3,
		headChance: 100,
		healthMultiplier: 4.5,
		id: "chaos",
		label: "Cursed",
		moveMultiplier: 1.15,
		scale: 1.65,
		share: 3,
		tokenChance: 100,
		tokenTier: "elite",
		xp: 400,
	},
] as const satisfies readonly RobotChargeClassDefinition[];

/** A Cursed robot rolls two different ones (chaos.inc). */
export const ROBOT_CHAOS_TRAITS = [
	{
		id: "vampiric",
		label: "Vampiric",
		text: "Heals 50% of the damage it deals.",
	},
	{
		id: "regenerating",
		label: "Regenerating",
		text: "Heals 2% of its maximum health every second.",
	},
	{
		id: "ironclad",
		label: "Ironclad",
		text: "Takes 35% less damage and is not knocked back.",
	},
	{
		id: "volatile",
		label: "Volatile",
		text: "Explodes a second after it dies, after a warning sound.",
	},
	{ id: "haste", label: "Haste", text: "Moves 40% faster." },
	{
		id: "uber_pulse",
		label: "Uber Pulse",
		text: "Every 15 seconds, 3 seconds of uber.",
	},
	{
		id: "kritz_bursts",
		label: "Kritz Bursts",
		text: "Every 10 seconds, 4 seconds of crits.",
	},
	{
		id: "hexed",
		label: "Hexed",
		text: "Mercs it hits are Marked for Death for 5 seconds.",
	},
] as const;
