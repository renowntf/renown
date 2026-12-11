// Email kit: the Renown palette (a light Mann Co. letter, with a dark timber
// twin), quality and coin colours, class names and fonts.
//
// Every colour is written inline in its light form, so a mail app that drops
// <style> still shows a tidy letter. Elements also carry a short class; the
// dark-mode block in the layout swaps each class to its dark twin.

import type { CoinTier, ItemQuality, TfClass } from "../types";

// ---------- The letter (light) ----------

export const C = {
	/** Soft boxes on the letter: codes, facts, receipts. */
	box: "#f2e9d3",
	/** The letter itself. */
	card: "#fbf6ea",
	/** XP and rank, on the letter. */
	gold: "#94680c",
	/** Headings. */
	head: "#2a2725",
	/** Body copy. */
	ink: "#2a2725",
	/** Hairlines and box edges. */
	line: "#e0d3b2",
	/** Links and the red labels: darker, so they read on paper. */
	link: "#9c2f32",
	/** Hints and footers. */
	muted: "#6e655a",
	/** The page around the letter. */
	page: "#e6dcc2",
	/** The red top rule, the button and small labels. */
	red: "#b8383b",
	redDark: "#7e2527",
	/** Second voice: the line under a heading. */
	soft: "#4f483f",
	/** The tan of the TF2 menus, for small accents. */
	tan: "#c5bba5",
	/** Empty part of a progress bar. */
	track: "#e6dcc2",
} as const;

// ---------- The timber desk (dark) ----------

/** The dark twin of each class. Used by the layout's dark-mode block. */
export const DARK = {
	box: "#2c2622",
	card: "#221d1a",
	head: "#f1e8d0",
	ink: "#ddd2b8",
	line: "#3d342d",
	link: "#e8853d",
	muted: "#a59a84",
	page: "#141110",
	soft: "#cbbfa5",
	track: "#3d342d",
} as const;

// ---------- TF2 colours ----------

/**
 * The game's own colours. They are made for a dark screen, so on the light
 * letter each one has a deeper twin with the same hue (LIGHT_TWIN), and the
 * dark-mode block puts the original back.
 */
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

/** Australium gold as the game draws it. On the letter it is C.gold. */
export const GAME_GOLD = "#e7b53b";

/** Game colour -> [class, colour on the letter]. Dark mode uses the key. */
const LIGHT_TWIN: Readonly<Record<string, readonly [string, string]>> = {
	"#6f9a78": ["q-gen", "#3f6e4b"],
	"#9a9184": ["q-grv", "#655e54"],
	"#a66bd0": ["q-unu", "#7440a0"],
	"#b2b2b2": ["q-nor", "#5f5b55"],
	"#c3c8cb": ["q-slv", "#56636b"],
	"#c07f45": ["q-brz", "#8f5524"],
	"#cf6a32": ["q-str", "#a84d1a"],
	"#e7b53b": ["q-gold", C.gold],
	"#e8853d": ["q-org", "#ad5216"],
	"#ffd700": ["q-uni", "#7f6400"],
};

export interface Tint {
	/** Class for the dark-mode swap, or "" when the colour has no twin. */
	cls: string;
	/** The colour to write inline. */
	color: string;
}

/** The colour to write on the letter for a game colour, and its class. */
export function tint(color: string): Tint {
	const twin = LIGHT_TWIN[color.toLowerCase()];
	return twin ? { cls: twin[0], color: twin[1] } : { cls: "", color };
}

/** CSS rules that put each game colour back in dark mode. */
export function gameColourRules(prefix: string): string {
	return Object.entries(LIGHT_TWIN)
		.map(
			([game, [cls]]) =>
				`${prefix}.${cls}{color:${game} !important}\n${prefix}.bg-${cls}{background-color:${game} !important}`
		)
		.join("\n");
}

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

/** The site's display face. Mail apps without web fonts get bold Verdana. */
export const FONT_HEAD = "'TF2 Build',Verdana,Geneva,sans-serif";
/** The site's label face, for small uppercase labels. */
export const FONT_LABEL = "'TF2 Secondary',Verdana,Geneva,sans-serif";
/** The site's text face. */
export const FONT_BODY = "Verdana,'DejaVu Sans',Geneva,sans-serif";
