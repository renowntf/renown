// The Smissmas 2026 weekly bosses, one for every week, Tuesday to Tuesday:
// a coal-fired Tank, a gift-wrapped Soldier, a sleigh-bell Demoknight, a
// chestnut-roasting Pyro and a Sentry Buster off Gray Mann's toy line. Each
// has one or two wild mechanics in holiday dress (see community-goals.ts);
// their HP numbers are shares of the boss's health.

import {
	ADMIN,
	componentPool,
	counterattackOf,
	critHoursOf,
	GRAY,
	healerEscort,
	killstreakOf,
	openingPhase,
	uberOf,
} from "./community-goals-authoring";
import type { CommunityGoalDefinition } from "./community-goals-definition";
import {
	paced,
	SMISSMAS_WEEK_DAYS,
	SMISSMAS_WEEK_HOURS,
	SMISSMAS_WEEKLY_HP,
	SMISSMAS_WEEKLY_REGEN,
} from "./community-goals-smissmas-parts";
import { smissmasWeek } from "./community-goals-smissmas-week";

/** One weekly boss for every week of Smissmas, Tuesday to Tuesday. */
export const SMISSMAS_WEEKLY_GOALS: readonly CommunityGoalDefinition[] = [
	smissmasWeek(
		0,
		{
			epithet: "The Coal-Fired Gift Nobody Asked For",
			flavour:
				"A Tank that burns coal, smells of brandy and weighs as much as a house. Nobody ordered it. It comes back every year anyway.",
			name: "The Fruitcake",
			robotId: "tank",
			title: "THE FRUITCAKE",
		},
		[
			openingPhase("Fresh From the Oven", "Still soft in the middle. Hit it."),
			{
				armor: 0.8,
				at: 0.5,
				line: "Two years old and harder than a Tank. Only Tanks seem to dent it now: Tank kills hit three times as hard.",
				name: "Rock Hard",
				regenMultiplier: 1.5,
				voice: {
					by: GRAY,
					line: "It only gets denser with age, gentlemen. Like you.",
				},
				weakPoints: { tanks: 3 },
			},
		],
		"The brandy glaze",
		"Fruitcake Survivor",
		"Fruitcake trophy",
		{
			"component-broken": [
				{ by: ADMIN, line: "A slice came off. Nobody eat it." },
			],
			counterattack: [
				{
					by: GRAY,
					line: "Nobody touched it all day, Administrator, so I regifted it. To you.",
				},
			],
			escaped: [{ by: GRAY, line: "Keep it. I have eleven more." }],
		},
		{
			components: componentPool(SMISSMAS_WEEKLY_HP, 0.015, [
				{
					goal: paced(60, 0.4, "day"),
					id: "candied-cherries",
					name: "Candied Cherries",
					stat: "tanksDestroyed",
				},
				{
					goal: paced(250, 0.4, "day"),
					id: "brandy-glaze",
					name: "Brandy Glaze",
					stat: "bombResets",
				},
				{
					goal: paced(600, 0.4, "day"),
					id: "marzipan-armour",
					name: "Marzipan Armour",
					stat: "giantsKilled",
				},
			]),
			// A quiet day and the fruitcake comes back, as it always does.
			counterattack: counterattackOf(
				"Regifted",
				SMISSMAS_WEEKLY_HP,
				SMISSMAS_WEEK_DAYS,
				0.02
			),
		}
	),
	smissmasWeek(
		1,
		{
			badges: ["festive/festive-rocket-launcher.webp"],
			epithet: "Some Assembly Required",
			flavour:
				"Every rocket comes in festive paper with a bow on top. The paper is also a rocket. So is the bow.",
			name: "Major Gift Wrap",
			robotId: "giant-soldier",
			title: "MAJOR GIFT WRAP",
		},
		[
			openingPhase("Under the Tree", "It is sitting very still and ticking."),
			{
				armor: 0.85,
				at: 0.6,
				line: "Gray Mann paid for double wrapping. Repairs run half again as fast.",
				name: "Double Wrapped",
				regenMultiplier: 1.5,
			},
			{
				armor: 0.85,
				at: 0.3,
				line: "Return to sender: every bomb you reset gets posted back at it for triple damage.",
				name: "Return to Sender",
				regenMultiplier: 1.5,
				voice: { by: ADMIN, line: "Send it back. Postage is on Mann Co." },
				weakPoints: { resets: 3 },
			},
		],
		"The wrapping station",
		"Unwrapped",
		"Gift Wrap trophy",
		{
			"crit-hours": [
				{
					by: ADMIN,
					line: "Unwrapping hour. Tear into it: every hit lands double.",
				},
			],
			uber: [
				{
					by: GRAY,
					line: "Bubble wrap, Administrator. Nothing gets through bubble wrap.",
				},
			],
			"uber-popped": [
				{ by: ADMIN, line: "Somebody popped all the bubbles. Hit it." },
			],
		},
		{
			critHours: critHoursOf("Unwrapping Hour", 3, true),
			uber: uberOf({
				goal: paced(250, 0.4, "hour", 3),
				hours: 3,
				label: "Send the bomb back up the chimney {goal} times",
				name: "Bubble Wrap",
				stat: "bombResets",
			}),
		}
	),
	smissmasWeek(
		2,
		{
			badges: ["festive/festive-stickybomb-launcher.webp"],
			epithet: "Jingle All the Way",
			flavour:
				"A Giant Demoknight who has not stopped carolling since November. You will hear him coming. That does not help.",
			name: "Sir Sleighs-a-Lot",
			robotId: "giant-demoknight",
			title: "SIR SLEIGHS-A-LOT",
		},
		[
			openingPhase("Dashing Through", "He charges. He always charges."),
			{
				armor: 0.85,
				at: 0.5,
				line: "His reindeer pit crew works double shifts, but they patch him with giants' parts: giants hit twice as hard.",
				name: "Bells On",
				regenMultiplier: 2,
				voice: { by: GRAY, line: "Faster, you tin reindeer. Faster!" },
				weakPoints: { giants: 2 },
			},
		],
		"His reindeer pit crew",
		"Sleigh Breaker",
		"Sleigh Bell trophy",
		{
			killstreak: [
				{
					by: ADMIN,
					line: "Dashing through, are we? Keep it up, every hour on the hour.",
				},
			],
			"killstreak-ended": [
				{ by: GRAY, line: "Out of breath? The reindeer are not." },
			],
		},
		{
			// Holding the streak takes half the hourly pace of damage.
			killstreak: killstreakOf(
				"Sleigh Ride",
				"damage",
				Math.round((SMISSMAS_WEEKLY_HP / SMISSMAS_WEEK_HOURS) * 0.5),
				0.2
			),
			// His shield takes fire and blasts on the chin.
			classResistance: {
				classes: ["pyro", "soldier", "demoman"],
				multiplier: 0.75,
			},
		}
	),
	smissmasWeek(
		3,
		{
			badges: ["festive/festive-flame-thrower.webp"],
			epithet: "Open Fire, Open Season",
			flavour:
				"Roasting chestnuts on an open fire. The chestnuts are fine. The open fire is the problem, and it is pointed at you.",
			name: "The Chestnut Roaster",
			robotId: "giant-pyro",
			title: "THE CHESTNUT ROASTER",
		},
		[
			openingPhase("Pilot Light", "Warm and toasty. For now."),
			{
				armor: 0.8,
				at: 0.5,
				escort: healerEscort(
					"Hot Cocoa Medics",
					["robots", "giants"],
					SMISSMAS_WEEKLY_HP,
					SMISSMAS_WEEKLY_REGEN,
					0.03
				),
				line: "It is roasting mercs now. Every teammate you thaw out (revive) hits it for triple damage.",
				name: "Nipping at Your Nose",
				regenMultiplier: 1.5,
				voice: { by: ADMIN, line: "Pick each other up. That is an order." },
				weakPoints: { revives: 3 },
			},
		],
		"Its pilot light",
		"Chestnut Cracker",
		"Chestnut trophy",
		{
			escort: [
				{
					by: GRAY,
					line: "Hot cocoa and Medi Guns, gentlemen. It has never felt better.",
				},
			],
			"escort-down": [
				{ by: ADMIN, line: "The cocoa is cold. Back to the roaster." },
			],
		}
	),
	smissmasWeek(
		4,
		{
			badges: ["festive/festive-wrench.webp"],
			epithet: "Fresh Off the Toy Line",
			flavour:
				"Gray Mann's toy factory made a million of these and addressed every one to you. It is ticking, it is hung over the fireplace, and it is walking toward your Engineer.",
			name: "The Stocking Stuffer",
			robotId: "sentry-buster",
			title: "THE STOCKING STUFFER",
		},
		[
			openingPhase("Hung With Care", "Do not shake it."),
			{
				armor: 0.85,
				at: 0.4,
				line: "The fuse is lit and repairs run double, but every Sentry Buster you stop hits it four times as hard.",
				name: "Fuse Lit",
				regenMultiplier: 2,
				voice: {
					by: GRAY,
					line: "Some assembly required. Some disassembly guaranteed.",
				},
				weakPoints: { busters: 4 },
			},
		],
		"Spare dynamite",
		"Stocking Stuffed",
		"Stocking trophy",
		{
			"component-broken": [
				{ by: ADMIN, line: "A piece of the wrapping is off. Keep unwrapping." },
			],
			uber: [
				{
					by: GRAY,
					line: "It is in a gift box, Administrator. You cannot open it before Smissmas.",
				},
			],
			"uber-popped": [
				{ by: ADMIN, line: "The box is open early. Nobody tell Gray Mann." },
			],
		},
		{
			components: componentPool(SMISSMAS_WEEKLY_HP, 0.015, [
				{
					goal: paced(120, 0.4, "day"),
					id: "big-red-bow",
					name: "Big Red Bow",
					stat: "sentryBustersDestroyed",
				},
				{
					goal: paced(250, 0.4, "day"),
					id: "fuse",
					name: "Fuse",
					stat: "bombResets",
				},
				{
					goal: paced(600, 0.4, "day"),
					id: "tinsel",
					name: "Tinsel Wrapping",
					stat: "giantsKilled",
				},
			]),
			uber: uberOf({
				goal: paced(120, 0.4, "hour", 3),
				hours: 3,
				label: "Defuse {goal} Sentry Busters",
				name: "Gift Box",
				stat: "sentryBustersDestroyed",
			}),
		}
	),
];
