// Taunts in the mock API's catalog (see dev-mock-cosmetics.ts). EXAMPLE DATA
// ONLY: the real catalog comes from Engineering's API.
//
// A taunt is a Catalog item of kind "taunt". Its id is the one the lobby's
// taunt list gives it (apps/web/src/components/lobby/taunts.ts, itemId), and
// the site sells only the taunts on that list: those it has an animation
// for. The site reads nothing but the id and the source from here.
//
// Prices follow Engineering's plan for the real catalog: 3 Refined for a
// one-class taunt, 4 for an all-class one, 5 for a partner taunt.
//
// Money rule: taunts are TF2's own animations, so metal only, never dollars.

const REFINED = 9;

export interface MockTaunt {
	blurb: string;
	id: string;
	kind: "taunt";
	name: string;
	quality: "unique";
	source:
		| { kind: "metal"; scrap: number }
		| { how: string; kind: "earned" }
		| { kind: "free" };
}

const allClass = (id: string, name: string, blurb: string): MockTaunt => ({
	blurb,
	id,
	kind: "taunt",
	name,
	quality: "unique",
	source: { kind: "metal", scrap: 4 * REFINED },
});

const oneClass = (id: string, name: string, blurb: string): MockTaunt => ({
	...allClass(id, name, blurb),
	source: { kind: "metal", scrap: 3 * REFINED },
});

const partner = (id: string, name: string, blurb: string): MockTaunt => ({
	...allClass(id, name, blurb),
	source: { kind: "metal", scrap: 5 * REFINED },
});

/** EXAMPLE DATA: one Catalog item for each taunt the lobby can play. */
export const MOCK_TAUNTS: readonly MockTaunt[] = [
	allClass(
		"taunt-schadenfreude",
		"Taunt: The Schadenfreude",
		"Point and laugh. Works on every class."
	),
	allClass(
		"taunt-commending-clap",
		"Taunt: Commending Clap",
		"A slow, approving clap for a job well done."
	),
	partner(
		"taunt-conga",
		"Taunt: Conga",
		"Start a conga line. Anyone can join in."
	),
	partner(
		"taunt-flippin-awesome",
		"Taunt: Flippin' Awesome",
		"Hold out your hands for a teammate to flip you."
	),
	partner(
		"taunt-kazotsky-kick",
		"Taunt: Kazotsky Kick",
		"Squat, kick, repeat. As long as you like."
	),
	partner(
		"taunt-mannrobics",
		"Taunt: Mannrobics",
		"Aerobics, Mann Co. style. Leg warmers not included."
	),
	allClass(
		"taunt-mourning-mercs",
		"Taunt: Mourning Mercs",
		"A quiet moment for the fallen."
	),
	partner(
		"taunt-rock-paper-scissors",
		"Taunt: Rock, Paper, Scissors",
		"Settle it the old way, best of one."
	),
	partner(
		"taunt-skullcracker",
		"Taunt: Skullcracker",
		"Offer a headbutt. Bring a hard skull."
	),
	partner(
		"taunt-square-dance",
		"Taunt: Square Dance",
		"Grab a partner and do-si-do."
	),
	allClass(
		"taunt-critical-fail",
		"Taunt: The Critical Fail",
		"Trip over nothing, in front of everyone."
	),
	allClass(
		"taunt-directors-vision",
		"Taunt: The Director's Vision",
		"Frame the shot with your fingers."
	),
	partner(
		"taunt-fist-bump",
		"Taunt: The Fist Bump",
		"Hold out a fist and wait for one back."
	),
	partner(
		"taunt-high-five",
		"Taunt: The High Five!",
		"Hand up. Leave nobody hanging."
	),
	allClass(
		"taunt-scaredy-cat",
		"Taunt: The Scaredy-Cat!",
		"Jump out of your skin at nothing."
	),
	allClass("taunt-unleashed-rage", "Taunt: Unleashed Rage", "Let it all out."),
	partner(
		"taunt-bear-hug",
		"Taunt: Bear Hug",
		"Arms wide for a big Heavy hug."
	),
	oneClass(
		"taunt-proletariat-posedown",
		"Taunt: The Proletariat Posedown",
		"Flex for the workers of the world."
	),
	oneClass(
		"taunt-russian-arms-race",
		"Taunt: The Russian Arms Race",
		"Show off the arms that carry the minigun."
	),
	oneClass(
		"taunt-meet-the-medic",
		"Taunt: The Meet the Medic",
		"The Medic's own showstopper."
	),
	oneClass(
		"taunt-sear-you-later",
		"Taunt: Sear You Later",
		"Say goodbye the Pyro way."
	),
	oneClass(
		"taunt-battin-a-thousand",
		"Taunt: Battin' a Thousand",
		"Toss a ball and swing for the fences."
	),
	oneClass(
		"taunt-showrunners-spirit",
		"Taunt: Showrunner's Spirit",
		"A Scout showstopper."
	),
	oneClass(
		"taunt-boston-breakdance",
		"Taunt: The Boston Breakdance",
		"Breakdancing, Boston style."
	),
	oneClass(
		"taunt-carlton",
		"Taunt: The Carlton",
		"The Scout's smoothest moves."
	),
	oneClass(
		"taunt-i-see-you",
		"Taunt: I See You",
		"Two fingers to the eyes, then at them."
	),
	partner(
		"taunt-neck-snap",
		"Taunt: Neck Snap",
		"A Soldier partner taunt with a nasty finish."
	),
	oneClass(
		"taunt-disco-fever",
		"Taunt: Disco Fever",
		"The Spy takes the dance floor."
	),
];

export const MOCK_TAUNTS_BY_ID: ReadonlyMap<string, MockTaunt> = new Map(
	MOCK_TAUNTS.map((taunt) => [taunt.id, taunt])
);
