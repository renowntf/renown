// The cosmetics mock's whole catalog (see dev-mock-cosmetics.ts), from
// dev-mock-cosmetics-wearables.ts and dev-mock-cosmetics-card.ts. The sheens,
// Australium weapons, pictures, lobby backgrounds and loading screens are the
// shared catalog's own (game-data).

import type {
	CosmeticItem,
	CosmeticKind,
} from "../apps/web/src/components/cosmetics/types";
import {
	COSMETIC_CATALOG,
	CUSTOM_TITLE_ID,
} from "../packages/game-data/src/index";
import {
	backdrops,
	banners,
	frames,
	nameplates,
	noisemakers,
	poses,
	profileEffects,
	unusuals,
} from "./dev-mock-cosmetics-card";
import { bars } from "./dev-mock-cosmetics-source";
import { hats, paints, titles } from "./dev-mock-cosmetics-wearables";

/** What weapons wear, the mercs as pictures and the custom title, as the real catalog has
 * them; none has a drawn effect. */
const realItems = (
	kind: "australium" | "avatar" | "sheen" | "title"
): CosmeticItem[] =>
	COSMETIC_CATALOG.filter((item) => item.kind === kind).map((item) => ({
		...item,
		effect: undefined,
		kind,
	}));

const backgrounds: readonly CosmeticItem[] = COSMETIC_CATALOG.flatMap((item) =>
	(item.kind === "lobby" || item.kind === "loading") &&
	item.source.kind === "bars"
		? [
				{
					blurb: item.blurb,
					id: item.id,
					image: item.image,
					kind: item.kind,
					name: item.name,
					quality: item.quality,
					source: bars(item.source.bars),
				},
			]
		: []
);

/** EXAMPLE DATA: every item in the cosmetics doc. */
export const MOCK_CATALOG: readonly CosmeticItem[] = [
	...paints,
	...titles,
	...realItems("title").filter((item) => item.id === CUSTOM_TITLE_ID),
	...hats,
	...frames,
	...backdrops,
	...realItems("avatar"),
	...unusuals,
	...profileEffects,
	...nameplates,
	...banners,
	...noisemakers,
	...poses,
	...realItems("sheen"),
	...realItems("australium"),
	...backgrounds,
];

export const CATALOG_BY_ID = new Map(
	MOCK_CATALOG.map((item) => [item.id, item])
);
export const catalogOfKind = (kind: CosmeticKind) =>
	MOCK_CATALOG.filter((item) => item.kind === kind);
