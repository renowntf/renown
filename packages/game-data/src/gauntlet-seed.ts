// Gauntlet mission seeds. A seed is 8 Crockford base32 characters, shown as
// XXXX-XXXX. It carries the squad size and the tier the mission was made for,
// so the seed and the map are all it takes to build the same mission again
// (gauntlet-procgen.ts): type `!seed XXXX-XXXX` on a Gauntlet server, or copy
// it from the Gauntlet board.
//
// 40 bits: 35 random bits, then the tier (2 bits), then mercs - 1 (3 bits).

import type { GauntletTier } from "./gauntlet-procgen-types";

const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const SALT_LIMIT = 2 ** 35;
export const GAUNTLET_SEED_LENGTH = 8;
export const GAUNTLET_MAX_MERCS = 6;

/** A seed as the API, the plugin and the board store it: 8 characters. */
export const GAUNTLET_SEED_PATTERN = /^[0-9A-HJKMNP-TV-Z]{8}$/;

export interface GauntletSeed {
	/** The 8-character code, no dash. */
	code: string;
	/** Mercs the mission is balanced for, 1 to 6. */
	mercs: number;
	/** 0 to 2^35 - 1: the random part. */
	salt: number;
	tier: GauntletTier;
}

/** Tiers by name, as the site and the chat say them. */
export const GAUNTLET_TIER_LABELS: Record<GauntletTier, string> = {
	0: "Normal",
	1: "Intermediate",
	2: "Advanced",
	3: "Expert",
};

/** Builds a seed from its parts. */
export function encodeGauntletSeed(
	mercs: number,
	tier: GauntletTier,
	salt: number
): GauntletSeed {
	const squad = Math.min(GAUNTLET_MAX_MERCS, Math.max(1, Math.trunc(mercs)));
	const random = Math.trunc(Math.abs(salt)) % SALT_LIMIT;
	let value = random * 32 + tier * 8 + (squad - 1);
	let code = "";
	for (let index = 0; index < GAUNTLET_SEED_LENGTH; index++) {
		code = `${ALPHABET[value % 32]}${code}`;
		value = Math.floor(value / 32);
	}
	return { code, mercs: squad, salt: random, tier };
}

/**
 * Reads a seed as a merc types it: case and dashes do not matter, and I and
 * L read as 1, O as 0. Null when it is not a seed.
 */
export function parseGauntletSeed(text: string): GauntletSeed | null {
	const code = text
		.trim()
		.toUpperCase()
		.replaceAll(/[\s-]/g, "")
		.replaceAll(/[IL]/g, "1")
		.replaceAll("O", "0");
	if (!GAUNTLET_SEED_PATTERN.test(code)) {
		return null;
	}
	let value = 0;
	for (const char of code) {
		value = value * 32 + ALPHABET.indexOf(char);
	}
	const squad = (value % 8) + 1;
	if (squad > GAUNTLET_MAX_MERCS) {
		return null;
	}
	const tier = (Math.floor(value / 8) % 4) as GauntletTier;
	return { code, mercs: squad, salt: Math.floor(value / 32), tier };
}

/** XXXX-XXXX: how the HUD, the chat and the board show a seed. */
export function formatGauntletSeed(code: string): string {
	return `${code.slice(0, 4)}-${code.slice(4)}`;
}

/** A new seed from a source of random numbers from 0 to 1. */
export function rollGauntletMissionSeed(
	mercs: number,
	tier: GauntletTier,
	random: () => number
): GauntletSeed {
	const high = Math.floor(random() * 2 ** 18);
	const low = Math.floor(random() * 2 ** 17);
	return encodeGauntletSeed(mercs, tier, high * 2 ** 17 + low);
}
