// The screens of the main menu, in the order the top bar, the phone's bar and
// the keys (1 to 7, Q and E) all follow. No markup here.

import type { GlyphName } from "../portal/shared";

export type PortalTab =
	| "portal"
	| "loadout"
	| "inventory"
	| "stats"
	| "records"
	| "contracts"
	| "shop";

export const TABS: readonly {
	glyph: GlyphName;
	id: PortalTab;
	label: string;
}[] = [
	{ glyph: "tab-play", id: "portal", label: "Play" },
	{ glyph: "tab-loadout", id: "loadout", label: "Loadout" },
	{ glyph: "tab-items", id: "inventory", label: "Items" },
	{ glyph: "tab-store", id: "shop", label: "Store" },
	{ glyph: "tab-contracts", id: "contracts", label: "Contracts" },
	{ glyph: "tab-stats", id: "stats", label: "Stats" },
	{ glyph: "tab-records", id: "records", label: "Records" },
];
