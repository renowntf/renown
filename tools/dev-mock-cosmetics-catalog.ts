// The cosmetics mock's whole catalog (see dev-mock-cosmetics.ts), from
// dev-mock-cosmetics-wearables.ts and dev-mock-cosmetics-card.ts.

import type {
	CosmeticItem,
	CosmeticKind,
} from "../apps/web/src/components/cosmetics/types";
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
import { hats, paints, titles } from "./dev-mock-cosmetics-wearables";

/** EXAMPLE DATA: every item in the cosmetics doc. */
export const MOCK_CATALOG: readonly CosmeticItem[] = [
	...paints,
	...titles,
	...hats,
	...frames,
	...backdrops,
	...unusuals,
	...profileEffects,
	...nameplates,
	...banners,
	...noisemakers,
	...poses,
];

export const CATALOG_BY_ID = new Map(
	MOCK_CATALOG.map((item) => [item.id, item])
);
export const catalogOfKind = (kind: CosmeticKind) =>
	MOCK_CATALOG.filter((item) => item.kind === kind);
