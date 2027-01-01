// What each playlist's picture shows (mode-plan.tsx draws it): the run from
// start to finish, one beat per tile. Every fact here is in game-data's
// playlist definitions or the manual; nothing is made up for the picture.
//
// The same file lives in apps/web (components/portal) and apps/fumadocs
// (components). See mode-plan.tsx for why.

/** How a tile is painted (styles/mode-plan.css). */
type Tone =
	| "blu"
	| "boss"
	| "ghost"
	| "live"
	| "locked"
	| "perk"
	| "prize"
	| "red"
	| "robot";

export interface ModePlanBeat {
	/** A renown.tf asset path, or a drawing below ("drop:2" puts 2 on it). */
	art: string;
	/** The picture fills the tile (a photo), not sits inside it (an icon). */
	cover?: true;
	name: string;
	note: string;
	tone: Tone;
}

export interface ModePlanDefinition {
	/** The one fact that sets the playlist apart, on the plate at the top. */
	badge: string;
	beats: readonly ModePlanBeat[];
	/** The playlist's name, as game-data has it. */
	label: string;
	/** What wins it, loses it or keeps it going, under the picture. */
	rule: string;
}

/** The playlists, in the order of the Play screen. */
export const MODE_PLAN_ORDER: readonly string[] = [
	"missions",
	"expeditions",
	"blitz",
	"elite",
	"raid",
	"escort",
	"invasion",
	"gauntlet",
	"civilian",
	"fort",
];

/** The run of each playlist. */
export const MODE_PLANS: Readonly<Record<string, ModePlanDefinition>> = {
	blitz: {
		badge: "1 modifier",
		beats: [
			{
				art: "/assets/renown/robots/heads/scout.webp",
				name: "Early waves",
				note: "Skipped",
				tone: "ghost",
			},
			{
				art: "/assets/tf2/mvm-credits.webp",
				name: "Starting cash",
				note: "Upgrade before the first robot",
				tone: "prize",
			},
			{
				art: "/assets/renown/robots/heads/soldier.webp",
				name: "3 waves to go",
				note: "You start here, with one modifier on",
				tone: "robot",
			},
			{
				art: "/assets/renown/robots/heads/heavy_boss.webp",
				name: "2 to go",
				note: "No warm-up waves",
				tone: "red",
			},
			{
				art: "/assets/renown/robots/heads/heavy_boss.trn_heavy_knight.webp",
				name: "Boss wave",
				note: "Over in about ten minutes",
				tone: "boss",
			},
		],
		label: "Blitz",
		rule: "A mission cut down to its last three waves, boss included, with one random modifier changing the rules.",
	},
	civilian: {
		badge: "8:00 to hold out",
		beats: [
			{
				art: "/assets/tf2/loadout/class-engineer.webp",
				name: "Three Engineers",
				note: "On your side, each at an open spot of its own",
				tone: "prize",
			},
			{
				art: "/assets/renown/robots/heads/soldier.webp",
				name: "The robots",
				note: "They go for the Engineers and for you",
				tone: "robot",
			},
			{
				art: "/assets/renown/robots/heads/sentry_buster.webp",
				name: "Split up",
				note: "The boss bar shows the Engineer in most trouble",
				tone: "live",
			},
			{
				art: "loop",
				name: "One down",
				note: "The wave starts again with three fresh Engineers",
				tone: "ghost",
			},
			{
				art: "/assets/tf2/contracker/star-on.webp",
				name: "Clock out",
				note: "All three up: 500 XP for every merc",
				tone: "prize",
			},
		],
		label: "Civilian",
		rule: "One wave: keep every Engineer up until the clock runs out and the run is won, then the next mission loads.",
	},
	elite: {
		badge: "2 modifiers",
		beats: [
			{
				art: "/assets/tf2/loadout/class-heavy.webp",
				name: "3 mercs or more",
				note: "Up to 10 on a Big Squad week",
				tone: "red",
			},
			{
				art: "/assets/renown/robots/heads/sentry_buster.webp",
				name: "Hard missions",
				note: "Advanced, Expert and Nightmare only",
				tone: "robot",
			},
			{
				art: "tags",
				name: "2 modifiers",
				note: "Stacked on every wave, new every Tuesday",
				tone: "perk",
			},
			{
				art: "/assets/renown/robots/heads/heavy_boss.trn_heavy_knight.webp",
				name: "Boss wave",
				note: "The last wave, with both still on",
				tone: "boss",
			},
			{
				art: "/assets/tf2/contracker/star-on.webp",
				name: "1.5x XP",
				note: "For clearing the hardest missions",
				tone: "prize",
			},
		],
		label: "Elite Ops",
		rule: "A full mission like Missions, but only the hard ones, with two modifiers on top. Hardcore turns off grave revives.",
	},
	escort: {
		badge: "10:00 on the clock",
		beats: [
			{
				art: "umbrella",
				name: "The Civilian",
				note: "Walks only while a merc is close",
				tone: "prize",
			},
			{
				art: "drop:1",
				name: "Drop point 1",
				note: "Reached: 250 XP for every merc",
				tone: "red",
			},
			{
				art: "umbrella",
				name: "Knocked down",
				note: "He can't die. Stand by him to get him up",
				tone: "ghost",
			},
			{
				art: "drop:2",
				name: "Drop point 2",
				note: "The next leg starts at once",
				tone: "live",
			},
			{
				art: "drop:3",
				name: "Drop point 3",
				note: "+500 XP, then a new escort starts",
				tone: "locked",
			},
		],
		label: "Escort",
		rule: "One wave: you walk him while the robots never stop coming. Win it or run out of time, and a new escort starts 10 seconds later.",
	},
	expeditions: {
		badge: "Never lost",
		beats: [
			{
				art: "/assets/tf2/loadout/class-scout.webp",
				name: "Drop in",
				note: "Join any time, straight into the fight",
				tone: "red",
			},
			{
				art: "/assets/renown/robots/heads/soldier.webp",
				name: "Endless survival",
				note: "No break: respawn where you fell",
				tone: "robot",
			},
			{
				art: "/assets/tf2/mvm-credits.webp",
				name: "Fill your haul",
				note: "Every credit adds bonus XP to it",
				tone: "prize",
			},
			{
				art: "/assets/tf2/art/red-teleporter.webp",
				cover: true,
				name: "Every few minutes",
				note: "A Teleporter opens for 60 seconds. Stand on it to bank the haul",
				tone: "red",
			},
			{
				art: "loop",
				name: "No end",
				note: "Extract, or stay and risk it for more",
				tone: "ghost",
			},
		],
		label: "Expeditions",
		rule: "One wave that never ends: no bomb, no hatch, no wave count. Extract and the haul is yours; leave without extracting and it is lost.",
	},
	fort: {
		badge: "8:00 to hold out",
		beats: [
			{
				art: "fort",
				name: "The fort",
				note: "Up before the wave, on the hatch side, with a marker",
				tone: "prize",
			},
			{
				art: "/assets/renown/robots/heads/soldier.webp",
				name: "The robots",
				note: "They come for the fort, not with a bomb",
				tone: "robot",
			},
			{
				art: "/assets/renown/robots/heads/tank.webp",
				name: "Heavy hitters",
				note: "Tanks, giants and Sentry Busters hurt it most",
				tone: "red",
			},
			{
				art: "loop",
				name: "Fort down",
				note: "The wave starts again with a new fort",
				tone: "ghost",
			},
			{
				art: "/assets/tf2/contracker/star-on.webp",
				name: "Clock out",
				note: "Still standing: 500 XP for every merc",
				tone: "prize",
			},
		],
		label: "Defend the Fort",
		rule: "One wave: keep the fort standing until the clock runs out and the run is won, then the next mission loads.",
	},
	gauntlet: {
		badge: "3 Spare Parts",
		beats: [
			{
				art: "/assets/renown/robots/heads/soldier.webp",
				name: "Clear a wave",
				note: "No respawns mid-wave, only grave revives",
				tone: "robot",
			},
			{
				art: "cards",
				name: "Pick a perk",
				note: "1 of 3, and it lasts the whole run",
				tone: "perk",
			},
			{
				art: "/assets/renown/bosses/horsemann.png",
				name: "Every 5th wave",
				note: "A Halloween boss joins the robots",
				tone: "boss",
			},
			{
				art: "/assets/renown/robots/heads/engineer.webp",
				name: "A wipe",
				note: "Costs 1 Spare Part and the wave starts again",
				tone: "red",
			},
			{
				art: "loop",
				name: "No Spare Parts left",
				note: "A wipe still restarts the wave",
				tone: "ghost",
			},
		],
		label: "Gauntlet",
		rule: "Endless waves, each one tougher than the last. The goal is depth.",
	},
	invasion: {
		badge: "You attack on BLU",
		beats: [
			{
				art: "/assets/tf2/loadout/class-heavy.webp",
				name: "You, on BLU",
				note: "Your squad attacks from BLU's base",
				tone: "blu",
			},
			{
				art: "point:A",
				name: "The objective",
				note: "The map's points, cart, hill or intelligence",
				tone: "blu",
			},
			{
				art: "/assets/renown/robots/renders/heavy.webp",
				name: "The robots",
				note: "The wave's robots defend RED",
				tone: "red",
			},
			{
				art: "/assets/renown/robots/heads/demo.webp",
				name: "The wave",
				note: "Take the objective or destroy every robot",
				tone: "prize",
			},
		],
		label: "Invasion",
		rule: "Attack on Teufort from BLU's side. If the map's clock runs out the wave is lost and starts again, as often as it takes.",
	},
	missions: {
		badge: "Up to 5 stars",
		beats: [
			{
				art: "/assets/renown/robots/heads/scout.webp",
				name: "Wave 1",
				note: "Robots carry the bomb to your hatch",
				tone: "robot",
			},
			{
				art: "/assets/renown/robots/heads/soldier.webp",
				name: "Wave 2",
				note: "A new mix of robots every wave",
				tone: "robot",
			},
			{
				art: "/assets/renown/robots/heads/tank.webp",
				name: "Later waves",
				note: "Giants and Tanks join in",
				tone: "red",
			},
			{
				art: "/assets/renown/robots/heads/heavy_boss.trn_heavy_knight.webp",
				name: "Boss wave",
				note: "The last wave of the mission",
				tone: "boss",
			},
			{
				art: "/assets/tf2/contracker/star-on.webp",
				name: "Mission won",
				note: "A faster clear earns more stars",
				tone: "prize",
			},
		],
		label: "Missions",
		rule: "Hold the hatch through every wave. A deployed bomb only loses that wave: it starts again and the run goes on.",
	},
	raid: {
		badge: "10:00 on the clock",
		beats: [
			{
				art: "point:A",
				name: "Point A",
				note: "Captured: 100 XP for every merc",
				tone: "red",
			},
			{
				art: "point:B",
				name: "Point B",
				note: "Captured: the next one goes live at once",
				tone: "red",
			},
			{
				art: "point:C",
				name: "Point C",
				note: "Live: stand on it. A robot on the point holds it",
				tone: "live",
			},
			{
				art: "point:D",
				name: "Point D",
				note: "Locked until C is taken",
				tone: "locked",
			},
			{
				art: "point:E",
				name: "Point E",
				note: "+500 XP, then a new raid starts",
				tone: "locked",
			},
		],
		label: "Raid",
		rule: "One wave: you attack while the robots never stop coming. Win it or run out of time, and a new raid starts 10 seconds later.",
	},
};
