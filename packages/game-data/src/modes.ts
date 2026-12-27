// The two Renown game modes: Missions ("rift") and Expeditions. AOT routes
// are normal maps the AOT plugin turns into Mann vs. Machine.

export type GameModeId = "rift" | "expedition" | "aot";

export interface ModeDefinition {
	accent: "red" | "blue" | "gold";
	cadence: string;
	description: string;
	eyebrow: string;
	id: GameModeId;
	label: string;
	objective: string;
	playerCount: string;
}

export const MODES = [
	{
		accent: "red",
		cadence: "Rotates every Tuesday",
		description:
			"Map-specific attack waves with a named boss and a clean finish line.",
		eyebrow: "Weekly Mission",
		id: "rift",
		label: "Missions",
		objective: "Hold the hatch through 8 waves",
		playerCount: "1-10 mercs",
	},
	{
		accent: "blue",
		cadence: "Daily featured map",
		description:
			"Endless pressure with no bomb objective, looping team contracts, and robots that roam the map and fight whoever they meet. Every merc has endless ammo and metal, constant health regen, faster attacks and reloads, and more max health.",
		eyebrow: "Infinite waves",
		id: "expedition",
		label: "Expedition",
		objective: "Survive as long as you can",
		playerCount: "1-10 mercs",
	},
] as const satisfies readonly ModeDefinition[];
