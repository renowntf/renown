// Community goals rotation: the season bosses, the named giants of the
// roster (MVM_ROBOTS ids), in their order. Admin's boss layer
// (tunables-bosses.ts) starts from this list.

import { ADMIN, GRAY } from "./community-goals-authoring";
import type { RotationBoss } from "./community-goals-rotation-config";

/** Season bosses: the named giants of the roster (MVM_ROBOTS ids). */
export const ROTATION_SEASON_BOSSES: readonly RotationBoss[] = [
	{
		epithet: "Knuckles of the Assembly Line",
		flavour:
			"A Heavy built for one job: walking up to people and punching them. Gray Mann gave it a promotion and a bigger fist.",
		kit: {
			// It has taken a punch from the best: heavy hitters do less.
			resist: ["heavy", "soldier", "demoman"],
			secondWind: "Second Round",
			voice: {
				"second-wind": [
					{ by: GRAY, line: "Get up, Captain. The bell has not rung." },
				],
				"second-wind-stopped": [
					{
						by: ADMIN,
						line: "Somebody threw in the towel before it could get up. Good.",
					},
				],
			},
		},
		name: "Captain Punch",
		phaseLine:
			"It cannot punch a bomb. Every bomb you reset hits it twice as hard.",
		phaseName: "Knuckle Sandwich",
		robotId: "captain-punch",
		title: "CAPTAIN PUNCH",
		weak: "resets",
		weakMultiplier: 2,
	},
	{
		epithet: "Every Rocket a Critical",
		flavour:
			"Gray Mann wired the crit button down and threw away the key. It has never fired a rocket that did not glow.",
		kit: {
			critHours: { announced: true, name: "Crit Malfunction" },
			secondWind: "Overclocked",
			voice: {
				"crit-hours": [
					{
						by: ADMIN,
						line: "Its crit boosters are wired backwards. For once the glow is on our side.",
					},
				],
			},
		},
		name: "Sergeant Crits",
		phaseLine:
			"Its crit boosters run hot. Every Sentry Buster you stop hits it three times as hard.",
		phaseName: "Running Hot",
		robotId: "sergeant-crits",
		title: "SERGEANT CRITS",
		weak: "busters",
		weakMultiplier: 3,
	},
	{
		epithet: "Commander of the Blast Radius",
		flavour:
			"It does not aim. It does not need to. Everything within forty feet of it has a very short career.",
		kit: {
			critHours: { announced: false, name: "Blowback" },
			uber: {
				label: "Stop {goal} Sentry Busters",
				name: "Blast Shield",
				stat: "sentryBustersDestroyed",
			},
			voice: {
				uber: [
					{
						by: GRAY,
						line: "A blast shield, Administrator. Rocket-proof. Mercenary-proof too.",
					},
				],
			},
		},
		name: "Chief Blast Soldier",
		phaseLine:
			"It is reloading between waves. Every wave you clear hits it twice as hard.",
		phaseName: "Shell Shock",
		robotId: "chief-blast-soldier",
		title: "CHIEF BLAST SOLDIER",
		weak: "waves",
		weakMultiplier: 2,
	},
	{
		epithet: "One Very Large Grenade",
		flavour:
			"Gray Mann asked for a Demoman who could level a city block. The engineers took him literally.",
		kit: {
			counterattack: "Fallout",
			uber: {
				label: "Destroy {goal} Tanks",
				name: "Lead Lining",
				stat: "tanksDestroyed",
			},
			voice: {
				counterattack: [
					{
						by: GRAY,
						line: "A quiet day, Administrator. My engineers used it to rebuild the warhead.",
					},
				],
			},
		},
		name: "Sir Nukesalot",
		phaseLine:
			"It is pulling parts off its own Tanks. Every Tank you stop hits it three times as hard.",
		phaseName: "Fallout",
		robotId: "sir-nukesalot",
		title: "SIR NUKESALOT",
		weak: "tanks",
		weakMultiplier: 3,
	},
	{
		epithet: "Demolitions, Grade A",
		flavour:
			"Sticky bombs by the crate and a fuse for a temper. It wants the hatch, and it wants it now.",
		kit: {
			counterattack: "Short Fuse",
			secondWind: "Dead Man's Switch",
			voice: {
				"second-wind": [
					{
						by: GRAY,
						line: "A dead man's switch, gentlemen. It was never going to go quietly.",
					},
				],
			},
		},
		name: "Major Bomber",
		phaseLine:
			"It wants that hatch. Every bomb you send back hits it twice as hard.",
		phaseName: "Short Fuse",
		robotId: "major-bomber",
		title: "MAJOR BOMBER",
		weak: "resets",
		weakMultiplier: 2,
	},
	{
		epithet: "Officer of the Glowing Rocket",
		flavour:
			"Major Crits outranks Sergeant Crits and will not let anyone forget it. Its rockets glow brighter too.",
		kit: {
			critHours: { announced: true, name: "Crits for Everyone" },
			resist: ["soldier", "heavy", "sniper"],
			voice: {
				"crit-hours": [
					{
						by: ADMIN,
						line: "Its crit supply has sprung a leak, and it is leaking on us. Hit it while you glow.",
					},
				],
			},
		},
		name: "Major Crits",
		phaseLine:
			"It is calling in its giants for cover. Every giant you destroy hits it twice as hard.",
		phaseName: "Pulling Rank",
		robotId: "major-crits",
		title: "MAJOR CRITS",
		weak: "giants",
		weakMultiplier: 2,
	},
	{
		epithet: "It Eats Mercenaries to Heal",
		flavour:
			"Every merc it takes down patches it up. Keep each other standing and it goes hungry.",
		kit: {
			counterattack: "Feeding Time",
			secondWind: "Heal on Kill",
			voice: {
				counterattack: [
					{
						by: GRAY,
						line: "Nobody came to fight it today, Administrator. So it fed.",
					},
				],
				"second-wind": [
					{ by: GRAY, line: "It ate well tonight, gentlemen. Look at it now." },
				],
			},
		},
		name: "The Heal-On-Kill Heavy",
		phaseLine:
			"It is starving. Every teammate you revive hits it three times as hard.",
		phaseName: "Hungry",
		robotId: "giant-heal-on-kill-heavy",
		title: "THE HEAL-ON-KILL HEAVY",
		weak: "revives",
		weakMultiplier: 3,
	},
];
