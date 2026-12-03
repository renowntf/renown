// The words and pictures of the Attack on Teufort page, in one place so the
// parts stay short. Facts about the mode follow the game-modes docs page
// (apps/fumadocs/content/docs/game-modes.mdx, "AOT routes inside the pool").

export const MAP_ART = "/assets/maps";
/** Map shots from the TF2 wiki, for the maps whose repo picture is an overview. */
export const AOT_ART = "/assets/aot";

/** A local picture through Next's own image optimizer, for CSS backgrounds. */
export function optimized(src: string, width: 640 | 1080 | 1920 = 640): string {
	return `/_next/image?url=${encodeURIComponent(src)}&w=${width}&q=75`;
}

export interface TourStop {
	body: string;
	/** Where the photo's best part is, for crops. */
	focus: string;
	id: string;
	lead: string;
	/** The game mode the map was built for. */
	mode: string;
	modeShort: "CTF" | "CP" | "KOTH" | "PL";
	name: string;
	/** Short tour notes under the text. */
	notes: [string, string][];
	photo: string;
}

export const STOPS: TourStop[] = [
	{
		body: "Two forts, one bridge, and a sewer nobody talks about. The robots have heard a lot about the bridge. They would like to cross it, preferably over you.",
		focus: "62% 40%",
		id: "2fort",
		lead: "Our first stop on the tour.",
		mode: "Capture the Flag",
		modeShort: "CTF",
		name: "2Fort",
		notes: [
			["Built for", "Capture the Flag"],
			["Tanks", "None. No cart track here."],
		],
		photo: `${MAP_ART}/ctf_2fort.png`,
	},
	{
		body: "Sun, dust and a train yard in the middle. Five control points, which the robots have counted twice. They are not here for the points.",
		focus: "50% 45%",
		id: "badlands",
		lead: "The dustiest stop in the desert.",
		mode: "Control Points",
		modeShort: "CP",
		name: "Badlands",
		notes: [
			["Built for", "Five control points"],
			["Tanks", "None. No cart track here."],
		],
		photo: `${AOT_ART}/badlands.webp`,
	},
	{
		body: "Molten metal on tap and a river of slag through the middle. The robots call it a spa. Do not join them in the water.",
		focus: "50% 50%",
		id: "foundry",
		lead: "Where Teufort keeps its fire.",
		mode: "Control Points",
		modeShort: "CP",
		name: "Foundry",
		notes: [
			["Built for", "Five control points"],
			["Tanks", "None. No cart track here."],
		],
		photo: `${AOT_ART}/foundry.webp`,
	},
	{
		body: "One hill, one point and snow on every roof. The robots do not feel the cold. They do not feel much of anything, which is why they keep coming up the hill.",
		focus: "30% 50%",
		id: "viaduct",
		lead: "Mind the drop on the way up.",
		mode: "King of the Hill",
		modeShort: "KOTH",
		name: "Viaduct",
		notes: [
			["Built for", "King of the Hill"],
			["Tanks", "None. No cart track here."],
		],
		photo: `${AOT_ART}/viaduct.webp`,
	},
	{
		body: "The only stop on the tour with a cart track, so the only one where a Tank comes along for the ride. It follows the cart's rails all the way up the mountain.",
		focus: "50% 45%",
		id: "upward",
		lead: "Last stop, and the steepest.",
		mode: "Payload",
		modeShort: "PL",
		name: "Upward",
		notes: [
			["Built for", "Payload"],
			["Tanks", "Yes. They ride the cart's track."],
		],
		photo: `${MAP_ART}/pl_upward.png`,
	},
];

/** The title's letters, each with a stop's scene inside it. */
export const TITLE_LETTERS: { letter: string; photo: string; at: string }[] = [
	{ at: "62% 30%", letter: "T", photo: `${MAP_ART}/ctf_2fort.png` },
	{ at: "40% 40%", letter: "E", photo: `${AOT_ART}/badlands.webp` },
	{ at: "50% 50%", letter: "U", photo: `${AOT_ART}/foundry.webp` },
	{ at: "45% 35%", letter: "F", photo: `${AOT_ART}/viaduct.webp` },
	{ at: "55% 40%", letter: "O", photo: `${MAP_ART}/pl_upward.png` },
	{ at: "30% 40%", letter: "R", photo: `${MAP_ART}/ctf_2fort.png` },
	{ at: "70% 45%", letter: "T", photo: `${AOT_ART}/badlands.webp` },
];

export interface Lookout {
	/** Shown after this stop. */
	after: string;
	/** A cut-out render of the game's own robot model (robots/models), which
	 * stands out of its panel. */
	art: string;
	/** The render's pixel size, as [width, height]. */
	artSize: [number, number];
	body: string;
	id: string;
	kicker: string;
	name: string;
}

export const LOOKOUTS: Lookout[] = [
	{
		after: "2fort",
		// The giant robot Heavy from the game model (robots/models/heavy_boss.glb).
		art: "/assets/renown/robots/renders/heavy_giant.webp",
		artSize: [493, 918],
		body: "Huge, slow and very hard to put down, with a minigun that never needs a break. Shoot the Medic behind it first. Then run.",
		id: "giant",
		kicker: "Watch out for",
		name: "Giant Heavies",
	},
	{
		after: "badlands",
		art: "/assets/renown/robots/renders/sentry_buster.webp",
		artSize: [589, 1062],
		body: "It has one job, and the job is your Engineer's Sentry. You will hear it before you see it. Move the Sentry, or say goodbye to it.",
		id: "buster",
		kicker: "Listen for the",
		name: "Sentry Buster",
	},
	{
		after: "viaduct",
		art: "/assets/renown/robots/renders/tank.webp",
		artSize: [956, 675],
		body: "Only where there is a cart track to follow, so on this tour only on Upward. On every other stop its waves are taken out of the mission.",
		id: "tank",
		kicker: "Stand clear of the",
		name: "Tank",
	},
];

/** The MvM wave bar under the robots: the locals you will meet. Giants get
 * TF2's red backing. Icons only: the real counts depend on the mission. */
export const LOCALS: { icon: string; name: string; giant?: boolean }[] = [
	{ icon: "scout", name: "Scouts" },
	{ icon: "soldier", name: "Soldiers" },
	{ icon: "pyro", name: "Pyros" },
	{ icon: "demo", name: "Demomen" },
	{ giant: true, icon: "heavy_giant", name: "Giant Heavies" },
	{ icon: "medic", name: "Medics" },
	{ icon: "sniper", name: "Snipers" },
	{ icon: "spy", name: "Spies" },
	{ giant: true, icon: "soldier_giant", name: "Giant Soldiers" },
	{ icon: "sentry_buster", name: "Sentry Busters" },
	{ giant: true, icon: "tank", name: "Tanks (Upward only)" },
];

export const QUEUES: { name: string; body: string; who: string }[] = [
	{
		body: "The mission's waves, a named boss and a finish line.",
		name: "Missions",
		who: "Up to 10 mercs",
	},
	{
		body: "Wave after wave with no final wave. Last as long as you can.",
		name: "Expedition",
		who: "Up to 10 mercs",
	},
];

export const FINE_PRINT: { q: string; a: string }[] = [
	{
		a: "No. Attack on Teufort is a route inside Renown's Missions and Expedition queues. Queue up as usual and some of your trips go to Teufort.",
		q: "Is this a new mode I have to pick?",
	},
	{
		a: "2Fort, Badlands, Foundry, Viaduct and Upward. More maps join as they pass the AOT test suite.",
		q: "Which maps are on the tour?",
	},
	{
		a: "Only on Upward, the one stop with a cart track. The Tank follows the cart's rails. Every other stop leaves the Tank at home.",
		q: "Do Tanks come to every map?",
	},
	{
		a: "You leave a grave marker. Any merc still standing can stand on it to bring you back, and every extra merc on it makes it faster.",
		q: "What happens when I go down?",
	},
	{
		a: "No. Charged robots only roll on Expeditions. Missions are timed and ranked, so every robot there is exactly the one the mission file made.",
		q: "Do charged robots show up on Missions?",
	},
	{
		a: "A giant too wide for a spawn room door shrinks until it fits and grows back outside. A robot still in its spawn room after a minute is removed so the wave can end.",
		q: "What if a robot gets stuck in its spawn?",
	},
	{
		a: "On 2Fort they go for RED's intel, the way they go for the hatch at a depot. On maps with no flag, a marker leads them to a RED merc while the wave runs.",
		q: "Where do the robots go on maps without a bomb hatch?",
	},
	{
		a: "Yes. AOT is its own SourceMod plugin. It runs without Renown, without the Renown API and without a database, on SourceMod 1.12 or newer with no extra extensions.",
		q: "I run a server. Can I host it myself?",
	},
];
