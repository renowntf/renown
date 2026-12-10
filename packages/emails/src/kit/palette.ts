// Email kit: the TF2 menu palette, quality and coin colours, class names
// and fonts.

import type { CoinTier, ItemQuality, TfClass } from "../types";

// ---------- The TF2 menu palette ----------

export const C = {
	faint: "#7d7365",
	/** Australium: XP and rank only. */
	gold: "#e7b53b",
	/** Ink on tan and paper. */
	ink: "#2a2725",
	inkMuted: "#665d50",
	muted: "#a59a84",
	/** Small uppercase labels on dark. */
	orange: "#e8853d",
	/** Menu panels. */
	panel: "#2a2420",
	panelEdge: "#3d342d",
	/** The Mann Co. dossier sheet. */
	paper: "#f3e9cf",
	paperEdge: "#d3c39b",
	paperTile: "#ebdfc1",
	plate: "#c5bba5",
	plateEdge: "#6e6656",
	/** Tan plate, top to bottom. */
	plateHi: "#f1e8d0",
	plateLo: "#9a9080",
	red: "#b8383b",
	redDark: "#8f2a2c",
	/** Body copy on dark. */
	text: "#ddd2b8",
	/** The dark timber the whole email sits on. */
	timber: "#1b1715",
} as const;

export const QUALITY_COLOURS: Readonly<Record<ItemQuality, string>> = {
	genuine: "#6f9a78",
	normal: "#b2b2b2",
	strange: "#cf6a32",
	unique: "#ffd700",
	unusual: "#a66bd0",
};

export const QUALITY_LABELS: Readonly<Record<ItemQuality, string>> = {
	genuine: "Genuine",
	normal: "Normal",
	strange: "Strange",
	unique: "Unique",
	unusual: "Unusual",
};

export const COIN_COLOURS: Readonly<Record<CoinTier, string>> = {
	australium: "#e7b53b",
	bronze: "#c07f45",
	gravel: "#9a9184",
	silver: "#c3c8cb",
};

export const COIN_LABELS: Readonly<Record<CoinTier, string>> = {
	australium: "Australium",
	bronze: "Bronze",
	gravel: "Gravel",
	silver: "Silver",
};

export const CLASS_NAMES: Readonly<Record<TfClass, string>> = {
	demoman: "Demoman",
	engineer: "Engineer",
	heavy: "Heavy",
	medic: "Medic",
	pyro: "Pyro",
	scout: "Scout",
	sniper: "Sniper",
	soldier: "Soldier",
	spy: "Spy",
};

/** Bold condensed, like TF2 Build. Outlook gets Impact through the .h class. */
export const FONT_HEAD =
	"'TF2 Build',Impact,'Arial Narrow Bold','Arial Narrow',sans-serif";
export const FONT_BODY = "Verdana,Geneva,sans-serif";
