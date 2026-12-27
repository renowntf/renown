// The looks of the Smissmas maps (packages/game-data/src/smissmas-maps.ts) for
// their profile pages, coloured from the picture on each page. They are kept
// apart from the other maps' looks in map-themes.ts, which reads them.

import type { MapTheme } from "./map-themes";

const SNOW =
	"radial-gradient(circle at 30% 20%, rgba(255, 255, 255, 0.06) 0 1px, transparent 1.5px) 0 0 / 19px 19px";

export const SMISSMAS_MAP_THEMES: Readonly<Record<string, MapTheme>> = {
	cp_outpost: {
		accent: "#7fb6d4",
		caption: "Outpost · the cliff side",
		deep: "#0e151b",
		ink: "#08202c",
		kicker: "Attack on Teufort · control points",
		letter: "#ffffff",
		lettering: "plain",
		letterShadow: "#35586e",
		over: "Attack on",
		panel: "#1a252e",
		scene:
			"Sheds and planks on a snowy cliff over cold water. Mind the edge, the robots will not.",
		texture: SNOW,
	},
	koth_databank_snowy: {
		accent: "#b79be0",
		caption: "Snowbank · the point",
		deep: "#14111c",
		ink: "#1b0f2e",
		kicker: "Attack on Teufort · king of the hill",
		letter: "#ffffff",
		lettering: "plain",
		letterShadow: "#55407c",
		over: "Attack on",
		panel: "#231e30",
		scene:
			"One point in front of the old mine house, with snow on every roof. Hold it while the robots come down both sides.",
		texture: SNOW,
	},
	koth_fjord: {
		accent: "#d3a878",
		caption: "Fjord · the point",
		deep: "#14110f",
		ink: "#2a1708",
		kicker: "Attack on Teufort · king of the hill",
		letter: "#f6ecd9",
		lettering: "plain",
		letterShadow: "#6b4526",
		over: "Attack on",
		panel: "#27211c",
		scene:
			"One point on a ledge in the rock, and something behind glass at the back of it. Do not ask the robots what it is.",
		texture: SNOW,
	},
	pl_permafrost: {
		accent: "#d98a6a",
		caption: "Permafrost · the cart road",
		deep: "#19110f",
		ink: "#2c1108",
		kicker: "Attack on Teufort · payload",
		letter: "#fbeee4",
		lettering: "sign",
		letterShadow: "#7a3423",
		over: "Attack on",
		panel: "#2d1f1b",
		scene:
			"A cart track through deep snow, between red timber sheds. The robots know the way to the end of the line.",
		texture: SNOW,
	},
};
