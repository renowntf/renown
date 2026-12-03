// More of the Attack on Teufort page's words: charged robots, how a normal
// map becomes Mann vs. Machine, the must-dos, and the server owner's kit.
// Every number here comes from the game-modes docs page
// (apps/fumadocs/content/docs/game-modes.mdx) or from @renown/game-data.

import {
	AOT_ROUTES,
	type AotRouteDefinition,
	EXPEDITION_AOT_MAPS,
	wavePlans,
} from "@renown/game-data";

/** The tour stop ids against TF2's map names. */
export const STOP_MAPS: Record<string, string> = {
	"2fort": "ctf_2fort",
	badlands: "cp_badlands",
	foundry: "cp_foundry",
	upward: "pl_upward",
	viaduct: "koth_viaduct",
};

export interface StopMission {
	difficulty: string;
	robots: number;
	route: AotRouteDefinition;
	/** Robots per wave that must die, not counting Tanks and bosses. */
	waves: { robots: number; health: number }[];
}

const DIFFICULTY: Record<string, string> = {
	adv: "Advanced",
	exp: "Expert",
	int: "Intermediate",
};

/** The AOT mission a stop runs, with its waves read from the mission file. */
export function stopMission(stopId: string): StopMission | null {
	const route = AOT_ROUTES.find((item) => item.mapId === STOP_MAPS[stopId]);
	if (!route) {
		return null;
	}
	const plans = wavePlans(route.popfile) ?? [];
	const waves = plans
		.filter((plan) => plan.robots > 0)
		.map((plan) => ({ health: plan.health, robots: plan.robots }));
	const tier = route.popfile.split("_")[2] ?? "";
	return {
		difficulty: DIFFICULTY[tier] ?? "Mission",
		robots: waves.reduce((sum, wave) => sum + wave.robots, 0),
		route,
		waves,
	};
}

/** Expedition maps that passed the AOT test suite, by tour stop name. */
export function expeditionStops(): { live: string[]; soon: string[] } {
	const name = (mapId: string) =>
		Object.entries(STOP_MAPS).find(([, map]) => map === mapId)?.[0] ?? mapId;
	const label = (id: string) =>
		id === "2fort" ? "2Fort" : id[0].toUpperCase() + id.slice(1);
	return {
		live: EXPEDITION_AOT_MAPS.filter((m) => m.suite === "pass").map((m) =>
			label(name(m.mapId))
		),
		soon: EXPEDITION_AOT_MAPS.filter((m) => m.suite !== "pass").map((m) =>
			label(name(m.mapId))
		),
	};
}

export interface ChargedTier {
	id: "overclocked" | "australium" | "cursed";
	name: string;
	reward: string;
	share: string;
	stats: string[];
}

export const CHARGED_TIERS: ChargedTier[] = [
	{
		id: "overclocked",
		name: "Overclocked",
		reward: "25 XP, and a token 40% of the time",
		share: "85% of charged robots",
		stats: ["1.3x size", "2x health", "1.3x damage", "Fires 10% faster"],
	},
	{
		id: "australium",
		name: "Australium",
		reward: "150 XP and a token, every time",
		share: "12% of charged robots",
		stats: [
			"1.65x size",
			"4.5x health",
			"1.75x damage",
			"Fires 30% faster",
			"Moves 15% faster",
		],
	},
	{
		id: "cursed",
		name: "Cursed",
		reward: "400 XP, a token, an Elite token and 10 Spell Shards",
		share: "3% of charged robots",
		stats: ["Australium, plus", "two curses", "announced in chat"],
	},
];

/** The curses: a Cursed robot rolls two different ones. */
export const CURSES: [string, string][] = [
	["Vampiric", "Heals half the damage it deals."],
	["Regenerating", "Heals 2% of its health every second."],
	["Ironclad", "Takes 35% less damage and shrugs off knockback."],
	["Volatile", "Blows up a second after it dies. You get a warning first."],
	["Haste", "Moves 40% faster."],
	["Uber Pulse", "Ubered for 3 seconds out of every 15."],
	["Kritz Bursts", "Crits for 4 seconds out of every 10."],
	["Hexed", "Marks the mercs it hits for death for 5 seconds."],
];

/** How a normal map turns into Mann vs. Machine, as the map loads. */
export const BEHIND_STEPS: { title: string; body: string }[] = [
	{
		body: "TF2 decides a map's mode the moment it loads. AOT slips the Mann vs. Machine switch into the map's own list before that happens, so the waves are there from the first second.",
		title: "Flip the switch",
	},
	{
		body: "The map gets robot spawns where the mission expects them: at hand-placed points where a map needs them, or where BLU starts a round. No map needs editing by hand to join the tour.",
		title: "Give the robots a door",
	},
	{
		body: "On 2Fort the robots go for RED's intel, the way they go for the hatch on an MvM map. On maps with no flag, a marker leads them to a RED merc while the wave runs.",
		title: "Give them somewhere to go",
	},
	{
		body: "Every RED resupply cabinet becomes an upgrade station, so you can spend your credits without walking back to a Mann Co. depot.",
		title: "Open the shop",
	},
	{
		body: "A giant too big for a spawn door shrinks until it fits, then grows back outside. A robot still in its spawn room after a minute is removed so the wave can end. Tanks follow the cart's track.",
		title: "Keep it moving",
	},
];

/** The must-dos: Renown's rules that come along on every stop. */
export const MUST_DOS: { art: string; title: string; body: string }[] = [
	{
		art: "/assets/renown/medals/field-medic.webp",
		body: "A downed merc leaves a grave marker. Stand on it to bring them back. Every extra merc on the marker speeds it up, like pushing a cart.",
		title: "Revive at the grave",
	},
	{
		art: "/assets/renown/medals/credit-runner.webp",
		body: "Credits are still the cash you pick up off the floor. The merc who grabs them gets all of it as XP too, and everyone else alive gets a tenth.",
		title: "Credits count as XP",
	},
	{
		art: "/assets/renown/medals/hold-the-line.webp",
		body: "Every RED resupply cabinet on the tour sells upgrades. Spend early, spend often.",
		title: "Shop at the cabinet",
	},
	{
		art: "/assets/renown/medals/team-player.webp",
		body: "Up to ten mercs a server. Bring a full team or meet one in the queue.",
		title: "Bring nine friends",
	},
	{
		art: "/assets/renown/medals/hatch-guardian.webp",
		body: "Each map brings its own contracts, so a trip to Teufort counts toward your season.",
		title: "Local contracts",
	},
	{
		art: "/assets/renown/medals/giant-slayer.webp",
		body: "Missions are timed and ranked. Every robot is the one the mission file made, so your clear time never rests on a lucky roll.",
		title: "Race the clock",
	},
];

export const HOST_FILES: [string, string][] = [
	["plugins/aot.smx", "The plugin. SourceMod 1.12 or newer, nothing else."],
	["configs/aot/popfiles.cfg", "Which maps run as AOT, and their mission."],
	[
		"configs/aot/map_entities.cfg",
		"Hand-placed robot spawns, and map parts to remove.",
	],
	["cfg/sourcemod/aot.cfg", "The settings below."],
	["scripts/population/*.pop", "The missions and their shared templates."],
	["scripting/include/aot.inc", "The API, for plugins built on top."],
];

export const HOST_SETTINGS: [string, string, string][] = [
	["aot_enabled", "1", "Run the listed maps as Mann vs. Machine."],
	[
		"aot_popfile",
		"auto",
		"One mission for every map, or auto to read the list.",
	],
	[
		"aot_marker_interval",
		"25",
		"Seconds before the robots' marker moves to another RED merc.",
	],
];
