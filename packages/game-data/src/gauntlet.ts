// Gauntlet, part 1: the run rules, the perk catalog and the seeded offer
// roll. A Gauntlet run is a squad's run on endless robot waves (the
// Expedition engine): after every cleared wave each merc of the run picks 1
// of 3 random perks that last the run, and the squad shares Spare Parts that
// a wipe spends. The playlist, its daily maps, its contracts and stats are
// in gauntlet-playlist.ts.
//
// The plugin (renown/gauntlet*.inc) mirrors GAUNTLET_PERKS and
// rollGauntletOffer in SourcePawn, and tools/plugin-test-fixtures.ts checks
// both against this file. The roll is integer-only for that reason; see
// "The offer roll" below for the exact steps.
//
// This file imports nothing at run time from index.ts.

import { fnv1a } from "./lib/seeded";

/* -------------------------------------------------------------------------- */
/* Run rules                                                                  */
/* -------------------------------------------------------------------------- */

/** The defaults of the plugin's ConVars (renown_gauntlet_*). */
export const GAUNTLET_SPARE_PARTS = 3;
export const GAUNTLET_PICK_SECONDS = 40;
export const GAUNTLET_BOSS_EVERY = 5;
export const GAUNTLET_WAVE_XP = 120;
export const GAUNTLET_BOSS_XP = 400;
/** Perks offered after each cleared wave. */
export const GAUNTLET_OFFER_SIZE = 3;
/** Waves cleared per star, and the most stars a run earns. */
export const GAUNTLET_WAVES_PER_STAR = 5;
export const GAUNTLET_MAX_STARS = 5;

/** Whether `wave` is a boss wave: every 5th wave a Halloween boss joins. */
export function isGauntletBossWave(
	wave: number,
	bossEvery: number = GAUNTLET_BOSS_EVERY
): boolean {
	return bossEvery > 0 && wave > 0 && wave % bossEvery === 0;
}

/** Boss waves among the first `wavesCleared` waves of a run. */
export function gauntletBossWavesCleared(
	wavesCleared: number,
	bossEvery: number = GAUNTLET_BOSS_EVERY
): number {
	return bossEvery > 0 ? Math.floor(Math.max(0, wavesCleared) / bossEvery) : 0;
}

/**
 * XP a merc is paid at the end of their run, before the playlist multiplier:
 * 120 per wave they cleared and 400 more per boss wave among them.
 */
export function gauntletRunXp(
	wavesCleared: number,
	bossEvery: number = GAUNTLET_BOSS_EVERY
): number {
	const waves = Math.max(0, Math.floor(wavesCleared));
	return (
		waves * GAUNTLET_WAVE_XP +
		gauntletBossWavesCleared(waves, bossEvery) * GAUNTLET_BOSS_XP
	);
}

/** Stars by depth: 1 per 5 waves cleared, at most 5. */
export function gauntletStars(wavesCleared: number): number {
	return Math.min(
		GAUNTLET_MAX_STARS,
		Math.floor(Math.max(0, wavesCleared) / GAUNTLET_WAVES_PER_STAR)
	);
}

/* -------------------------------------------------------------------------- */
/* Perk catalog                                                               */
/* -------------------------------------------------------------------------- */

export type GauntletPerkQuality = "unique" | "strange" | "unusual";

/** The most levels of a perk, by quality. */
export const GAUNTLET_MAX_LEVEL: Readonly<Record<GauntletPerkQuality, number>> =
	{
		strange: 2,
		unique: 3,
		unusual: 1,
	};

/** One item-tooltip line: an upside ("up", blue) or a downside ("down", red). */
export interface GauntletPerkLine {
	kind: "up" | "down";
	text: string;
}

export interface GauntletPerk {
	id: string;
	name: string;
	quality: GauntletPerkQuality;
	maxLevel: number;
	/** The TF2 classes it applies to; null for every class. */
	classes: readonly string[] | null;
	/** File name under /assets/renown/upgrades, without ".webp". */
	icon: string;
	/** The tooltip lines of one level, upsides first. */
	lines: readonly GauntletPerkLine[];
	/** The numbers of one level, in the order of the lines (percent, health,
	 * seconds, damage). The plugin applies these. */
	numbers: readonly number[];
}

function perk(
	id: string,
	name: string,
	quality: GauntletPerkQuality,
	icon: string,
	numbers: readonly number[],
	up: readonly string[],
	down: readonly string[] = []
): GauntletPerk {
	return {
		classes: null,
		icon,
		id,
		lines: [
			...up.map((text) => ({ kind: "up" as const, text })),
			...down.map((text) => ({ kind: "down" as const, text })),
		],
		maxLevel: GAUNTLET_MAX_LEVEL[quality],
		name,
		numbers,
		quality,
	};
}

/**
 * Every perk, in roll order (the roll picks by index in this list, so the
 * order is part of the plugin's parity). Icons are the closest TF2 upgrade
 * station or achievement icon already in the site's assets.
 */
export const GAUNTLET_PERKS: readonly GauntletPerk[] = [
	// Unique: up to 3 levels.
	perk(
		"quick_hands",
		"Quick Hands",
		"unique",
		"tf_demoman_kill_x_with_directpipe",
		[15],
		["+15% faster reload"]
	),
	perk(
		"sandbag_plating",
		"Sandbag Plating",
		"unique",
		"tf_heavy_heal_medikits",
		[25],
		["+25 max health"]
	),
	perk(
		"steady_aim",
		"Steady Aim",
		"unique",
		"tf_sniper_headshot_post_invuln",
		[8],
		["+8% damage"]
	),
	perk(
		"fleet_foot",
		"Fleet Foot",
		"unique",
		"tf_scout_long_distance_runner",
		[7],
		["+7% move speed"]
	),
	perk(
		"deep_pockets",
		"Deep Pockets",
		"unique",
		"upgrade_metalcapacity",
		[25],
		["+25% clip and reserve ammo"]
	),
	perk(
		"field_medic",
		"Field Medic",
		"unique",
		"tf_medic_assist_demoman",
		[30],
		["Grave revives 30% faster"]
	),
	perk(
		"thick_skin",
		"Thick Skin",
		"unique",
		"upgrade_resistance_bullet",
		[7],
		["-7% damage taken"]
	),
	perk(
		"scrap_collector",
		"Scrap Collector",
		"unique",
		"tf_engineer_dispenser_heal_grind",
		[20],
		["+20% XP from credits"]
	),
	// Strange: up to 2 levels.
	perk(
		"bloodthirst",
		"Bloodthirst",
		"strange",
		"tf_demoman_charge_kill",
		[12],
		["+12 health per robot kill"]
	),
	perk(
		"rapid_fire",
		"Rapid Fire",
		"strange",
		"upgrade_attackspeed",
		[10],
		["+10% fire rate"]
	),
	perk(
		"second_wind",
		"Second Wind",
		"strange",
		"tf_heavy_survive_crocket",
		[1, 2],
		[
			"Once per wave, lethal damage leaves you at 1 HP",
			"2 s of invulnerability after it",
		]
	),
	perk(
		"giant_slayer",
		"Giant Slayer",
		"strange",
		"tf_demoman_kill_x_heavies_fullhp_onedet",
		[20],
		["+20% damage to giants and Tanks"]
	),
	perk(
		"overheal",
		"Overheal",
		"strange",
		"upgrade_medigun_duration",
		[40],
		["+40% more overheal from Medics and dispensers"]
	),
	perk(
		"scavenger",
		"Scavenger",
		"strange",
		"tf_sniper_jarate_extinguish",
		[30],
		["Robot kills drop a small ammo pack 30% of the time"]
	),
	// Unusual: once per run.
	perk(
		"glass_cannon",
		"Glass Cannon",
		"unusual",
		"tf_soldier_kill_sniper_while_dead",
		[35, 30],
		["+35% damage"],
		["-30% max health"]
	),
	perk(
		"spare_part",
		"Spare Part",
		"unusual",
		"w_builder",
		[1],
		["The squad gains 1 Spare Part"]
	),
	perk(
		"killing_spree",
		"Killing Spree",
		"unusual",
		"tf_soldier_shoot_mult_crits",
		[3, 5, 5],
		["3 kills within 5 s give 5 s of mini-crits"]
	),
	perk(
		"phoenix",
		"Phoenix",
		"unusual",
		"upgrade_burn_duration",
		[250, 10, 50],
		[
			"Once per wave, going down makes a 250 damage explosion around you",
			"You revive 10 s later at half health",
		]
	),
];

export type GauntletPerkId = string;
/** Levels a merc holds, by perk id. Missing means none. */
export type GauntletBuild = Readonly<Record<GauntletPerkId, number>>;

const PERKS_BY_ID = new Map(GAUNTLET_PERKS.map((entry) => [entry.id, entry]));

export function gauntletPerkById(id: string): GauntletPerk | undefined {
	return PERKS_BY_ID.get(id);
}

export function isGauntletPerkId(value: unknown): value is GauntletPerkId {
	return typeof value === "string" && PERKS_BY_ID.has(value);
}

/** Whether a perk applies to a merc of `classId` (null: not known yet). */
export function gauntletPerkFits(
	entry: Pick<GauntletPerk, "classes">,
	classId: string | null
): boolean {
	return (
		entry.classes === null ||
		(classId !== null && entry.classes.includes(classId))
	);
}

const ROMAN = ["", "I", "II", "III", "IV", "V"];

/** "Rapid Fire II": the name with the level, for a perk of more than one. */
export function gauntletPerkLabel(id: GauntletPerkId, level: number): string {
	const entry = gauntletPerkById(id);
	if (!entry) {
		return id;
	}
	return entry.maxLevel > 1
		? `${entry.name} ${ROMAN[level] ?? level}`
		: entry.name;
}

/* -------------------------------------------------------------------------- */
/* The offer roll                                                             */
/* -------------------------------------------------------------------------- */
//
// Every step is unsigned 32-bit integer math, so SourcePawn's signed cells
// give the same bits: `Math.imul` is a plain `*`, `>>> 0` is nothing, and a
// logical right shift is `>>>`.
//
// 1. state = FNV-1a 32-bit of the run id (ASCII), offset 0x811C9DC5,
//    prime 0x01000193.
// 2. state ^= wave * 0x9E3779B1; state ^= accountId * 0x85EBCA77 (the
//    merc's 32-bit Steam account id).
// 3. Murmur3's finalizer: state ^= state >>> 16; state *= 0x85EBCA6B;
//    state ^= state >>> 13; state *= 0xC2B2AE35; state ^= state >>> 16.
//    A state of 0 becomes 0x6D2B79F5.
// 4. Each draw: xorshift32 (state ^= state << 13; state ^= state >>> 17;
//    state ^= state << 5), then draw(n) = (state >>> 1) % n, a 31-bit value
//    so a signed modulo gives the same answer.
// 5. Three quality draws, one per slot, always made: r = draw(100). Wave
//    cleared 1-3: Unique. From 4: r < 25 Strange. From 8: r < 10 Unusual,
//    r < 35 Strange. Otherwise Unique.
// 6. After a boss wave, if no slot rolled Unusual, the last slot is Unusual.
// 7. Per slot in order: the eligible perks of its quality (catalog order,
//    below max level, fitting the class, not excluded, not already in the
//    offer). None left: the eligible perks of the other qualities, Unique,
//    Strange, Unusual in that order, the first quality that has any. The
//    slot takes candidates[draw(count)]; no draw when there is none, and the
//    offer is shorter.

const GOLDEN = 0x9e_37_79_b1;
const ACCOUNT_MIX = 0x85_eb_ca_77;
const FMIX_1 = 0x85_eb_ca_6b;
const FMIX_2 = 0xc2_b2_ae_35;
const ZERO_STATE = 0x6d_2b_79_f5;

/** The roll's starting state for one run, wave and merc (steps 1 to 3). */
export function gauntletRollSeed(
	runId: string,
	wave: number,
	accountId: number
): number {
	let state = fnv1a(runId);
	state = (state ^ Math.imul(wave | 0, GOLDEN)) >>> 0;
	state = (state ^ Math.imul(accountId | 0, ACCOUNT_MIX)) >>> 0;
	state = (state ^ (state >>> 16)) >>> 0;
	state = Math.imul(state, FMIX_1) >>> 0;
	state = (state ^ (state >>> 13)) >>> 0;
	state = Math.imul(state, FMIX_2) >>> 0;
	state = (state ^ (state >>> 16)) >>> 0;
	return state === 0 ? ZERO_STATE : state;
}

/** A xorshift32 stream from `seed`: draw(n) is 0 to n - 1 (step 4). */
export function gauntletDrawer(seed: number): (count: number) => number {
	let state = seed >>> 0;
	return (count) => {
		state = (state ^ (state << 13)) >>> 0;
		state = (state ^ (state >>> 17)) >>> 0;
		state = (state ^ (state << 5)) >>> 0;
		return (state >>> 1) % count;
	};
}

/** The quality one draw of 0-99 gives after clearing `wave` (step 5). */
export function gauntletOfferQuality(
	wave: number,
	roll: number
): GauntletPerkQuality {
	if (wave >= 8 && roll < 10) {
		return "unusual";
	}
	if (wave >= 8 ? roll < 35 : wave >= 4 && roll < 25) {
		return "strange";
	}
	return "unique";
}

const QUALITY_ORDER: readonly GauntletPerkQuality[] = [
	"unique",
	"strange",
	"unusual",
];

export interface GauntletOfferOptions {
	/** The wave just cleared was a boss wave: the offer has an Unusual.
	 * Default: the wave is a multiple of GAUNTLET_BOSS_EVERY. */
	bossCleared?: boolean;
	/** Perks this server cannot run (no tf2attributes), never offered. */
	exclude?: readonly GauntletPerkId[];
}

/**
 * The perks offered to one merc after clearing `wave` of run `runId`: up to
 * 3 different ids, the same for the same input on the API, the site and the
 * plugin. `accountId` is the merc's 32-bit Steam account id, `owned` the
 * levels they hold, `classId` their TF2 class ("scout"; null when unknown,
 * which leaves out class-specific perks).
 */
export function rollGauntletOffer(
	runId: string,
	wave: number,
	accountId: number,
	owned: GauntletBuild,
	classId: string | null,
	options: GauntletOfferOptions = {}
): GauntletPerkId[] {
	const draw = gauntletDrawer(gauntletRollSeed(runId, wave, accountId));
	const qualities = Array.from({ length: GAUNTLET_OFFER_SIZE }, () =>
		gauntletOfferQuality(wave, draw(100))
	);
	const boss = options.bossCleared ?? isGauntletBossWave(wave);
	if (boss && !qualities.includes("unusual")) {
		qualities[qualities.length - 1] = "unusual";
	}
	const excluded = new Set(options.exclude ?? []);
	const eligible = GAUNTLET_PERKS.filter(
		(entry) =>
			(owned[entry.id] ?? 0) < entry.maxLevel &&
			gauntletPerkFits(entry, classId) &&
			!excluded.has(entry.id)
	);
	const offer: GauntletPerkId[] = [];
	for (const quality of qualities) {
		const open = eligible.filter((entry) => !offer.includes(entry.id));
		let candidates = open.filter((entry) => entry.quality === quality);
		for (const other of QUALITY_ORDER) {
			if (candidates.length > 0) {
				break;
			}
			candidates = open.filter((entry) => entry.quality === other);
		}
		if (candidates.length > 0) {
			offer.push((candidates[draw(candidates.length)] as GauntletPerk).id);
		}
	}
	return offer;
}

/** The merc's build after taking `id`: one level more, up to its max. */
export function withGauntletPerk(
	owned: GauntletBuild,
	id: GauntletPerkId
): GauntletBuild {
	const entry = gauntletPerkById(id);
	if (!entry) {
		return owned;
	}
	return { ...owned, [id]: Math.min(entry.maxLevel, (owned[id] ?? 0) + 1) };
}
