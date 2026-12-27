// Each map's own look, for its profile page: the colours of the place, the
// way its name is lettered, a line that sets the scene, and the words on its
// poster. The stock maps take their words from Valve's own art: Coal Town's
// "Greetings from" postcard, Mannworks' Mann Co. sign, Decoy's "This is NOT
// a trap for robots" board, the Mecha Update's Engineer vs. Mecha-Engineer
// poster and Ghost Town's Wave 666. Workshop maps take their colours from the
// picture their authors published. The typeface itself is in map-fonts.ts.

import { SMISSMAS_MAP_THEMES } from "./map-themes-smissmas";

/** How the name is lettered on the poster. Each is a style in map-profile.css. */
export type MapLettering =
	| "bill"
	| "blackletter"
	| "film"
	| "marquee"
	| "neon"
	| "painted"
	| "plain"
	| "postcard"
	| "sign";

export interface MapTheme {
	/** The main colour of the place, for headings, bars and edges. */
	accent: string;
	/** The deep background colour the page sinks into. */
	deep: string;
	/** A lighter mid tone for panels. */
	panel: string;
	/** Ink on the accent colour. */
	ink: string;
	/** The colour the name is lettered in. */
	letter: string;
	/** The hard shadow under the lettering. */
	letterShadow: string;
	/** How the name is lettered. */
	lettering: MapLettering;
	/** A CSS filter for the poster photograph, for a picture too dark to
	 *  print as it is. */
	photo?: string;
	/** A texture under the page: CSS background layers. */
	texture?: string;
	/** A word for the place, shown over the scene line. Workshop maps credit
	 *  their authors here instead. */
	kicker?: string;
	/** One line that sets the scene. Workshop maps get theirs from the catalog. */
	scene?: string;
	/** The name as the map's own art spells it, when the game's list differs. */
	title?: string;
	/** Lettered over the title on the poster, the way Valve's art does it. */
	over?: string;
	/** Lettered under the title on the poster. */
	tagline?: string;
	/** Printed in the poster's bottom margin. */
	caption?: string;
}

const FALLBACK: MapTheme = {
	accent: "#70b04a",
	deep: "#151c12",
	ink: "#10160c",
	letter: "#f3e9cf",
	letterShadow: "#3d6e1f",
	lettering: "plain",
	panel: "#22301c",
};

export const MAP_THEMES: Readonly<Record<string, MapTheme>> = {
	mvm_bigrock: {
		accent: "#e0763a",
		deep: "#1f120c",
		ink: "#2a1206",
		kicker: "Mecha Update · desert rocket base",
		letter: "#d8402a",
		letterShadow: "#2a0f1e",
		lettering: "film",
		panel: "#3a2014",
		scene:
			"The largest Mann vs. Machine map there is: a long, long walk for the robots, unless a Mecha-Engineer builds them a shortcut.",
		over: "Engineer vs.",
		tagline: "Mecha-Engineer",
		caption: "30.48 metres · 100 feet · (it will not be)",
		texture:
			"repeating-linear-gradient(170deg, rgba(255,180,120,0.05) 0 3px, transparent 3px 22px), repeating-linear-gradient(10deg, rgba(0,0,0,0.12) 0 2px, transparent 2px 30px)",
	},
	mvm_coaltown: {
		accent: "#f2a03d",
		deep: "#14100d",
		ink: "#1d1205",
		kicker: "Hale's Coal Town · Mann Mining Company",
		letter: "#f6ecd2",
		letterShadow: "#b8383b",
		lettering: "postcard",
		panel: "#241c16",
		scene:
			"A desert mining town turned museum, gift shop and all. Now the robots want the tour.",
		title: "Coal Town",
		over: "Greetings from",
		caption: "Mann Mining Company · Coal Town",
		texture:
			"radial-gradient(circle at 20% 30%, rgba(255,255,255,0.05) 0 1px, transparent 1.5px) 0 0 / 23px 23px, radial-gradient(circle at 70% 60%, rgba(255,255,255,0.035) 0 1px, transparent 1.5px) 0 0 / 31px 31px",
	},
	mvm_decoy: {
		accent: "#5fb3b3",
		deep: "#10181a",
		ink: "#0a1e1e",
		kicker: "A perfectly normal Mann Co. facility",
		letter: "#f6f2e4",
		letterShadow: "#1a2326",
		lettering: "painted",
		panel: "#1b2a2c",
		scene:
			"Built by Soldier out of sweat, deception and lie-paint, to lure the robots away from the real thing.",
		over: "This IS Mann Co. headquarters",
		tagline: "This is NOT a trap for robots",
		caption: "Top secret · Do not show to robots",
		texture:
			"repeating-linear-gradient(90deg, rgba(255,255,255,0.03) 0 1px, transparent 1px 28px), repeating-linear-gradient(0deg, rgba(255,255,255,0.03) 0 1px, transparent 1px 28px)",
	},
	mvm_ghost_town: {
		accent: "#38f3ab",
		deep: "#0d1013",
		ink: "#062018",
		kicker: "Scream Fortress · Halloween",
		letter: "#7dff9a",
		letterShadow: "#4a1f7a",
		lettering: "bill",
		panel: "#181d24",
		scene:
			"Coal Town after dark. One wave, 911 robots risen as zombies, and nine Tanks behind them.",
		over: "Wave 666",
		tagline: "666 is where we started",
		caption: "Mann Mining Company · after hours",
	},
	mvm_mannhattan: {
		accent: "#ffcc4d",
		deep: "#0a0f1e",
		ink: "#1d1606",
		kicker: "Two Cities · the big city",
		letter: "#ffcc4d",
		letterShadow: "#7a1f2a",
		lettering: "marquee",
		panel: "#141c33",
		scene:
			"Mann Co.'s own Manhattan. Hold the gates, or the robots take the whole city block by block.",
		over: "The city that never sleeps",
		caption: "Mannhattan · gate control",
		photo: "brightness(1.75) saturate(1.3) contrast(1.04) sepia(0.12)",
		texture:
			"linear-gradient(transparent 70%, rgba(255,204,77,0.04) 70% 72%, transparent 72%) 0 0 / 14px 14px, linear-gradient(90deg, transparent 70%, rgba(255,204,77,0.04) 70% 72%, transparent 72%) 0 0 / 14px 14px",
	},
	mvm_mannworks: {
		accent: "#f4c430",
		deep: "#121314",
		ink: "#1b1503",
		kicker: "Mann Co. quicklime works · alpine night",
		letter: "#f1ecdc",
		letterShadow: "#2c3539",
		lettering: "sign",
		panel: "#1f2224",
		scene:
			"The factory up in the mountains. Two lanes, one hatch, and the night shift is all mercenaries.",
		tagline: "We used to sell products, now we fight robots",
		caption: "Mannworks · plant 03",
		texture:
			"repeating-linear-gradient(90deg, rgba(255,255,255,0.025) 0 2px, transparent 2px 40px)",
	},
	mvm_rottenburg: {
		accent: "#c0563b",
		deep: "#111611",
		ink: "#240c06",
		kicker: "Two Cities · the old country",
		letter: "#f3e7c9",
		letterShadow: "#6a1f12",
		lettering: "blackletter",
		panel: "#1e281d",
		scene:
			"Cobbled streets, timber houses and stone towers, and a long look down every lane.",
		over: "Willkommen in",
		caption: "Rottenburg · old town",
		texture:
			"repeating-linear-gradient(90deg, rgba(120,80,50,0.12) 0 6px, transparent 6px 46px), repeating-linear-gradient(0deg, rgba(120,80,50,0.08) 0 4px, transparent 4px 52px)",
	},

	// ---------- TF2's own maps, played as MvM with Attack on Teufort ----------
	// Lettered in TF2 Build, the type of TF2's own loading screens.
	ctf_2fort: {
		accent: "#c94a3d",
		deep: "#16110f",
		ink: "#2a0d09",
		kicker: "Attack on Teufort · capture the flag",
		letter: "#f6ecd2",
		letterShadow: "#395c78",
		lettering: "film",
		over: "Attack on Teufort",
		panel: "#2a1c18",
		scene:
			"The oldest fight in TF2: two forts, one bridge, a sewer underneath. Tonight both forts are on the same side.",
		tagline: "Two forts. One bridge. No truce.",
		caption: "2Fort · Teufort, RED base",
		texture:
			"repeating-linear-gradient(90deg, rgba(185, 60, 50, 0.07) 0 24px, rgba(57, 92, 120, 0.07) 24px 48px)",
	},
	cp_badlands: {
		accent: "#e19a47",
		deep: "#1c130c",
		ink: "#2a1605",
		kicker: "Attack on Teufort · control points",
		letter: "#f6e3bf",
		letterShadow: "#8a3a1c",
		lettering: "postcard",
		over: "Attack on",
		panel: "#33231a",
		scene:
			"Five points across a desert rail yard, cliffs on every side. The robots take the long way round.",
		caption: "Badlands · rail yard and bridge",
		texture:
			"repeating-linear-gradient(170deg, rgba(255, 190, 120, 0.05) 0 3px, transparent 3px 26px)",
	},
	cp_foundry: {
		accent: "#ef7a2e",
		deep: "#141210",
		ink: "#2a1103",
		kicker: "Attack on Teufort · control points",
		letter: "#f3ecdf",
		letterShadow: "#5a2a12",
		lettering: "sign",
		over: "Attack on",
		panel: "#24201c",
		scene:
			"A steel works, still running. Molten metal under the catwalks, and the robots coming through the yard.",
		tagline: "Mind the vats",
		caption: "Foundry · the middle yard",
		texture:
			"repeating-linear-gradient(90deg, rgba(255, 255, 255, 0.025) 0 2px, transparent 2px 36px)",
	},
	koth_viaduct: {
		accent: "#8cc6e0",
		deep: "#0f151a",
		ink: "#0a1d28",
		kicker: "Attack on Teufort · king of the hill",
		letter: "#ffffff",
		letterShadow: "#3a5f78",
		lettering: "plain",
		over: "Attack on",
		panel: "#1b252d",
		scene:
			"One point under a snowy mountain bridge. Hold it while the robots come down from both sides.",
		tagline: "Hold the hill",
		caption: "Viaduct · the point",
		texture:
			"radial-gradient(circle at 30% 20%, rgba(255, 255, 255, 0.06) 0 1px, transparent 1.5px) 0 0 / 19px 19px",
	},
	pl_upward: {
		accent: "#d6a24a",
		deep: "#16130e",
		ink: "#271a05",
		kicker: "Attack on Teufort · payload",
		letter: "#f6ecd2",
		letterShadow: "#5b3a1a",
		lettering: "plain",
		over: "Attack on",
		panel: "#2a2318",
		scene:
			"A payload road that winds up the mountain. The robots bring their own cargo this time.",
		tagline: "All the way up",
		caption: "Upward · the cart road",
		texture:
			"repeating-linear-gradient(10deg, rgba(255, 220, 160, 0.04) 0 2px, transparent 2px 30px)",
	},

	// ---------- Steam Workshop maps, coloured from their own pictures ----------
	mvm_area_52_rc4: {
		accent: "#f08a3c",
		deep: "#12191b",
		ink: "#2a1203",
		letter: "#f6f1e4",
		letterShadow: "#c2551a",
		lettering: "plain",
		panel: "#1e2a2d",
	},
	mvm_badwater_final: {
		accent: "#e2884a",
		deep: "#1e130d",
		ink: "#2a1206",
		letter: "#f6ecd2",
		letterShadow: "#9c3a22",
		lettering: "postcard",
		panel: "#33211a",
	},
	mvm_coastrock_rc3: {
		accent: "#35c6e8",
		deep: "#0c1a24",
		ink: "#04202a",
		letter: "#ffffff",
		letterShadow: "#0e6f93",
		lettering: "plain",
		panel: "#14293a",
	},
	mvm_downtown_final4b: {
		accent: "#f2b25c",
		deep: "#15121f",
		ink: "#2a1a05",
		letter: "#ffe3a8",
		letterShadow: "#5b3a7a",
		lettering: "plain",
		panel: "#231f33",
	},
	mvm_giza_b7: {
		accent: "#f0a13a",
		deep: "#1a0f1c",
		ink: "#2a1704",
		letter: "#f7d58b",
		letterShadow: "#5a1f3a",
		lettering: "marquee",
		panel: "#2c1b2e",
	},
	mvm_intersection: {
		accent: "#7fb2d9",
		deep: "#10161c",
		ink: "#0a1a26",
		letter: "#ffffff",
		letterShadow: "#24506e",
		lettering: "plain",
		panel: "#1c2731",
	},
	mvm_isolation_rc3: {
		accent: "#b9d4e6",
		deep: "#11161c",
		ink: "#101a22",
		letter: "#eef5fa",
		letterShadow: "#8a2f26",
		lettering: "plain",
		panel: "#1d252e",
	},
	mvm_meltdown_rc7: {
		accent: "#e0483c",
		deep: "#141716",
		ink: "#260806",
		letter: "#f4f4f0",
		letterShadow: "#a52a22",
		lettering: "plain",
		panel: "#212625",
	},
	mvm_metro_rc4: {
		accent: "#ff4fb4",
		deep: "#0d0b1a",
		ink: "#26041a",
		letter: "#ff6cc8",
		letterShadow: "#2b6cff",
		lettering: "neon",
		panel: "#1a1730",
	},
	mvm_newnormandy: {
		accent: "#9fc27a",
		deep: "#0f1712",
		ink: "#101c08",
		letter: "#e9e2c4",
		letterShadow: "#2f4a2c",
		lettering: "plain",
		panel: "#1b281f",
	},
	mvm_sequoia_rc8: {
		accent: "#6fbfa6",
		deep: "#0c1513",
		ink: "#06201a",
		letter: "#efe6cf",
		letterShadow: "#7a4a22",
		lettering: "postcard",
		panel: "#162420",
	},
	mvm_spacepost_rc1b: {
		accent: "#e2553d",
		deep: "#0a0b12",
		ink: "#260a05",
		letter: "#f2f2f2",
		letterShadow: "#b03322",
		lettering: "plain",
		panel: "#171923",
	},
	mvm_underground_rc4: {
		accent: "#d9a441",
		deep: "#0e1012",
		ink: "#221704",
		letter: "#f0e2bf",
		letterShadow: "#6b3a16",
		lettering: "plain",
		panel: "#1a1d21",
	},
	mvm_underworld_rc3: {
		accent: "#ff8a3a",
		deep: "#0d0a10",
		ink: "#2a1002",
		letter: "#ffb14a",
		letterShadow: "#1f5fb8",
		lettering: "bill",
		panel: "#1d1620",
	},
	mvm_waterfront_rc4: {
		accent: "#5cc0d6",
		deep: "#0e161a",
		ink: "#05202a",
		letter: "#ffffff",
		letterShadow: "#10181c",
		lettering: "painted",
		panel: "#18262c",
	},
	mvm_yucatan_rc4: {
		accent: "#f2b632",
		deep: "#10160f",
		ink: "#231803",
		letter: "#f7c948",
		letterShadow: "#6a2e12",
		lettering: "plain",
		panel: "#1c261a",
	},
};

export function mapTheme(mapId: string): MapTheme {
	return MAP_THEMES[mapId] ?? SMISSMAS_MAP_THEMES[mapId] ?? FALLBACK;
}
