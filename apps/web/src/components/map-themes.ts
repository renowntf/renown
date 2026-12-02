// Each map's own look, for its profile page: the colours of the place, a
// texture that belongs to it, and a line that sets the scene. Every theme is
// read off the map itself: Coal Town's lantern-lit mine at night, Mannhattan's
// skyline, Rottenburg's timber village, Ghost Town's haunted green.

export interface MapTheme {
	/** The main colour of the place, for headings, bars and edges. */
	accent: string;
	/** The deep background colour the page sinks into. */
	deep: string;
	/** A lighter mid tone for panels. */
	panel: string;
	/** The glow behind the title. */
	glow: string;
	/** Ink on the accent colour. */
	ink: string;
	/** A texture over the page: CSS background layers. */
	texture: string;
	/** A word for the place, shown over the title. */
	kicker: string;
	/** One line that sets the scene. */
	scene: string;
}

const FALLBACK: MapTheme = {
	accent: "#70b04a",
	deep: "#151c12",
	glow: "rgba(112, 176, 74, 0.35)",
	ink: "#10160c",
	kicker: "Community map",
	panel: "#22301c",
	scene: "Made by the community, run on Renown's servers.",
	texture:
		"repeating-linear-gradient(135deg, rgba(255,255,255,0.025) 0 2px, transparent 2px 12px)",
};

export const MAP_THEMES: Readonly<Record<string, MapTheme>> = {
	mvm_bigrock: {
		accent: "#e0763a",
		deep: "#1f120c",
		glow: "rgba(240, 140, 70, 0.4)",
		ink: "#2a1206",
		kicker: "Badlands quarry",
		panel: "#3a2014",
		scene: "Red rock, open ground and a long way down. Giants walk it slow.",
		texture:
			"repeating-linear-gradient(170deg, rgba(255,180,120,0.05) 0 3px, transparent 3px 22px), repeating-linear-gradient(10deg, rgba(0,0,0,0.12) 0 2px, transparent 2px 30px)",
	},
	mvm_coaltown: {
		accent: "#f2a03d",
		deep: "#0e0c0b",
		glow: "rgba(242, 160, 61, 0.38)",
		ink: "#1d1205",
		kicker: "Mining town · night shift",
		panel: "#201a15",
		scene:
			"Lanterns on the shaft, coal dust in the air, and robots down every track.",
		texture:
			"radial-gradient(circle at 20% 30%, rgba(255,255,255,0.05) 0 1px, transparent 1.5px) 0 0 / 23px 23px, radial-gradient(circle at 70% 60%, rgba(255,255,255,0.035) 0 1px, transparent 1.5px) 0 0 / 31px 31px",
	},
	mvm_decoy: {
		accent: "#5fb3b3",
		deep: "#10181a",
		glow: "rgba(95, 179, 179, 0.35)",
		ink: "#0a1e1e",
		kicker: "Teufort outskirts",
		panel: "#1b2a2c",
		scene:
			"A Mann Co. front in the desert. Split spawns, cover everywhere, sand in the gears.",
		texture:
			"repeating-linear-gradient(90deg, rgba(255,255,255,0.03) 0 1px, transparent 1px 28px), repeating-linear-gradient(0deg, rgba(255,255,255,0.03) 0 1px, transparent 1px 28px)",
	},
	mvm_ghost_town: {
		accent: "#38f3ab",
		deep: "#0b1210",
		glow: "rgba(56, 243, 171, 0.32)",
		ink: "#062018",
		kicker: "Haunted · Nightmare",
		panel: "#13201c",
		scene:
			"One wave that never lets up, and the dead walk the streets with the robots.",
		texture:
			"radial-gradient(60% 40% at 80% 0%, rgba(56,243,171,0.12), transparent 70%), radial-gradient(40% 30% at 10% 100%, rgba(240,138,36,0.10), transparent 70%)",
	},
	mvm_mannhattan: {
		accent: "#ffcc4d",
		deep: "#0a0f1e",
		glow: "rgba(110, 150, 255, 0.35)",
		ink: "#1d1606",
		kicker: "Teufort metro · after dark",
		panel: "#141c33",
		scene:
			"Hold the gates or lose the city. Every lit window is somebody watching.",
		texture:
			"linear-gradient(transparent 70%, rgba(255,204,77,0.04) 70% 72%, transparent 72%) 0 0 / 14px 14px, linear-gradient(90deg, transparent 70%, rgba(255,204,77,0.04) 70% 72%, transparent 72%) 0 0 / 14px 14px",
	},
	mvm_mannworks: {
		accent: "#f4c430",
		deep: "#121314",
		glow: "rgba(244, 196, 48, 0.32)",
		ink: "#1b1503",
		kicker: "Mann Co. industrial",
		panel: "#1f2224",
		scene:
			"The factory floor where it all gets built. Two lanes, one hatch, no breaks.",
		texture:
			"repeating-linear-gradient(135deg, rgba(244,196,48,0.06) 0 10px, transparent 10px 20px) 0 0 / 100% 12px no-repeat, repeating-linear-gradient(90deg, rgba(255,255,255,0.025) 0 2px, transparent 2px 40px)",
	},
	mvm_rottenburg: {
		accent: "#c0563b",
		deep: "#111611",
		glow: "rgba(150, 190, 120, 0.3)",
		ink: "#240c06",
		kicker: "Badlands village",
		panel: "#1e281d",
		scene:
			"Timber, plaster and red roofs. Narrow streets, and a long look down every one.",
		texture:
			"repeating-linear-gradient(90deg, rgba(120,80,50,0.12) 0 6px, transparent 6px 46px), repeating-linear-gradient(0deg, rgba(120,80,50,0.08) 0 4px, transparent 4px 52px)",
	},
};

export function mapTheme(mapId: string): MapTheme {
	return MAP_THEMES[mapId] ?? FALLBACK;
}
