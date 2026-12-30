// Taunts in the mock API (see dev-mock-cosmetics.ts): the Catalog's own taunt
// items, and EXAMPLE DATA for what the example merc has on Steam and where
// they put their taunts, kept in memory.
//
//   PUT  /api/renown/cosmetics/taunts   { off, slots, victory? }
//   GET  /api/renown/cosmetics/victory?ids=a,b   every other merc poses
//
//   MOCK_STEAM_TAUNTS=off   no taunts in the example merc's TF2 backpack

import {
	COSMETIC_CATALOG,
	type CosmeticItem,
	cleanTauntBarChoice,
	type TauntBarChoice,
} from "../packages/game-data/src/index";

export const MOCK_TAUNTS: readonly CosmeticItem[] = COSMETIC_CATALOG.filter(
	(item) => item.kind === "taunt"
);

export const MOCK_TAUNTS_BY_ID: ReadonlyMap<string, CosmeticItem> = new Map(
	MOCK_TAUNTS.map((taunt) => [taunt.id, taunt])
);

/** EXAMPLE DATA: a one-class, an all-class and a partner taunt from TF2. */
const STEAM_TAUNTS =
	process.env.MOCK_STEAM_TAUNTS === "off"
		? []
		: ["taunt-kazotsky-kick", "taunt-directors-vision", "taunt-boston-breakdance"];

let bar: TauntBarChoice | null = null;

/** What the mock's cosmetics answer says about taunts. */
export function mockMyTaunts() {
	return {
		...(STEAM_TAUNTS.length > 0 ? { steamTaunts: STEAM_TAUNTS } : {}),
		...(bar ? { tauntBar: bar } : {}),
	};
}

/** Keeps the bar; null when it is not one. */
export function mockSaveTaunts(body: unknown): TauntBarChoice | null {
	const next = cleanTauntBarChoice(body);
	bar = next ?? bar;
	return next;
}

const POSES = ["schadenfreude", "directors-vision", "conga"] as const;

/** EXAMPLE DATA: the first merc asked for chose none, the others one each. */
export function mockVictoryTaunts(
	ids: readonly string[]
): Record<string, string> {
	return Object.fromEntries(
		ids
			.slice(1)
			.map((id, index) => [id, POSES[index % POSES.length] ?? POSES[0]])
	);
}
