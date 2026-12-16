// What the brand kit page shows: every logo in the kit, the colours and the
// rules. The files themselves sit in public/brand, copied from the logo kit
// (the full kit is public/brand/renown-logo-kit.zip).

/** The backdrop a logo is shown on, so each one sits where it is meant to. */
export type BrandBackdrop = "paper" | "wall" | "red" | "photo";

export interface BrandLogo {
	backdrop: BrandBackdrop;
	/** File name in public/brand, without the extension. */
	file: string;
	name: string;
	/** Where to use it, in a few words. */
	note: string;
	/** The PNG's size, as it ends the file name ("2048", "2400w"). */
	png: string;
	/** The drawing's width and height, from its viewBox. */
	size: readonly [number, number];
	/** A wide one gets a whole row of its grid. */
	wide?: boolean;
}

export const BRAND_KIT_ZIP = "/brand/renown-logo-kit.zip";
export const BRAND_KIT_ZIP_SIZE = "4.0 MB";

export const MARKS: readonly BrandLogo[] = [
	{
		backdrop: "photo",
		file: "renown-rosette-game",
		name: "Game",
		note: "Cream with the dark edge and drop, as in the site's top bar. Works on anything.",
		png: "2048",
		size: [486, 628],
	},
	{
		backdrop: "paper",
		file: "renown-rosette-red",
		name: "RED",
		note: "The main colour, for light backgrounds.",
		png: "2048",
		size: [406, 508],
	},
	{
		backdrop: "paper",
		file: "renown-rosette-ink",
		name: "Ink",
		note: "For light backgrounds, when red is too loud.",
		png: "2048",
		size: [406, 508],
	},
	{
		backdrop: "wall",
		file: "renown-rosette-cream",
		name: "Cream",
		note: "For dark backgrounds.",
		png: "2048",
		size: [406, 508],
	},
	{
		backdrop: "red",
		file: "renown-rosette-white",
		name: "White",
		note: "For dark or red backgrounds.",
		png: "2048",
		size: [406, 508],
	},
	{
		backdrop: "paper",
		file: "renown-rosette-black",
		name: "Black",
		note: "One colour, for print and stamps.",
		png: "2048",
		size: [406, 508],
	},
];

export const BADGES: readonly BrandLogo[] = [
	{
		backdrop: "wall",
		file: "renown-badge-round",
		name: "Round badge",
		note: "A red disc, for avatars and social profiles.",
		png: "1024",
		size: [1024, 1024],
	},
	{
		backdrop: "wall",
		file: "renown-app-icon",
		name: "App icon",
		note: "A red square with the mark in the middle half, safe for round and squircle crops.",
		png: "1024",
		size: [1024, 1024],
	},
	{
		backdrop: "paper",
		file: "renown-avatar-dark",
		name: "Dark avatar",
		note: "The cream mark on the site's dark page colour, for dark mode profiles. Safe for round crops.",
		png: "1024",
		size: [1024, 1024],
	},
	{
		backdrop: "paper",
		file: "renown-avatar-dark-red",
		name: "Dark avatar, red",
		note: "The same with a red mark.",
		png: "1024",
		size: [1024, 1024],
	},
	{
		backdrop: "paper",
		file: "renown-avatar-black",
		name: "Black avatar",
		note: "A white mark on pure black, flat, for social profiles. Safe for round crops.",
		png: "1024",
		size: [1024, 1024],
	},
	{
		backdrop: "paper",
		file: "renown-header-black",
		name: "Black header",
		note: "The white mark and RENOWN on pure black, 1500 by 500, for profile headers on X and other socials.",
		png: "1500x500",
		size: [1500, 500],
		wide: true,
	},
];

export const LOCKUPS: readonly BrandLogo[] = [
	{
		backdrop: "photo",
		file: "renown-tf-lockup-game",
		name: "RENOWN.TF",
		note: "With the orange .TF, exactly as the site shows it.",
		png: "2400w",
		size: [622, 117],
	},
	{
		backdrop: "photo",
		file: "renown-lockup-game",
		name: "Game lockup",
		note: "Mark and RENOWN with the dark edge and drop.",
		png: "2400w",
		size: [489, 117],
	},
	{
		backdrop: "wall",
		file: "renown-wordmark-game",
		name: "Wordmark",
		note: "The word alone, for tight spaces next to the mark.",
		png: "2400w",
		size: [396, 92],
	},
	{
		backdrop: "paper",
		file: "renown-lockup-ink",
		name: "Ink",
		note: "For light backgrounds. The mark stays red.",
		png: "2400w",
		size: [477, 92],
	},
	{
		backdrop: "paper",
		file: "renown-lockup-black",
		name: "Black",
		note: "One colour, for print.",
		png: "2400w",
		size: [477, 92],
	},
	{
		backdrop: "wall",
		file: "renown-lockup-cream",
		name: "Cream",
		note: "For dark backgrounds.",
		png: "2400w",
		size: [477, 92],
	},
	{
		backdrop: "red",
		file: "renown-lockup-white",
		name: "White",
		note: "For red or dark backgrounds.",
		png: "2400w",
		size: [477, 92],
	},
];

export interface BrandColour {
	hex: string;
	/** Dark text on it, or light. */
	ink: "dark" | "light";
	name: string;
	use: string;
}

export const COLOURS: readonly BrandColour[] = [
	{
		hex: "#B8383B",
		ink: "light",
		name: "RED",
		use: "The mark and the main colour",
	},
	{ hex: "#EBE2CA", ink: "dark", name: "Cream", use: "The word" },
	{
		hex: "#FDF4E4",
		ink: "dark",
		name: "Bright cream",
		use: "The mark on icons",
	},
	{ hex: "#E8853D", ink: "dark", name: "Orange", use: "The .TF" },
	{ hex: "#26170E", ink: "light", name: "Edge", use: "The outline and drop" },
	{ hex: "#2A2725", ink: "light", name: "Ink", use: "Text on light colours" },
	{ hex: "#1B1715", ink: "light", name: "Page", use: "The site's background" },
];

/** What not to do, each shown on a mark that does it. */
export const DONTS: readonly { id: string; label: string }[] = [
	{ id: "stretch", label: "Stretch or squash it" },
	{ id: "recolour", label: "Recolour it" },
	{ id: "tilt", label: "Tilt or spin it" },
	{ id: "glow", label: "Add glows or effects" },
];
