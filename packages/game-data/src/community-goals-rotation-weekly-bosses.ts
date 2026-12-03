// Community goals rotation: the weekly bosses, giants and the Tank
// (MVM_ROBOTS ids), in their order. Admin's boss layer (tunables-bosses.ts)
// starts from this list.

import { ADMIN, GRAY } from "./community-goals-authoring";
import type { RotationBoss } from "./community-goals-rotation-config";

/** Weekly bosses: giants and the Tank (MVM_ROBOTS ids). */
export const ROTATION_WEEKLY_BOSSES: readonly RotationBoss[] = [
	{
		epithet: "Rolling Slowly Toward Your Hatch",
		flavour:
			"Forty tonnes of Gray Mann's finest, with a bomb in the back and nowhere else to be.",
		kit: {
			components: [
				{ id: "left-tread", name: "Left Tread", stat: "tanksDestroyed" },
				{ id: "right-tread", name: "Right Tread", stat: "giantsKilled" },
				{ id: "bomb-bay", name: "Bomb Bay", stat: "bombResets" },
				{ id: "boiler", name: "Boiler", stat: "wavesCleared" },
			],
			counterattack: "Pit Crew",
			voice: {
				"component-broken": [
					{
						by: ADMIN,
						line: "A piece of the Tank fell off. Find the next piece.",
					},
				],
				counterattack: [
					{
						by: GRAY,
						line: "My pit crew worked through the night, Administrator. Yours slept.",
					},
				],
			},
		},
		name: "The Iron Hearse",
		phaseLine:
			"Its treads are slipping. Every Tank you stop hits it three times as hard.",
		phaseName: "Throwing a Tread",
		robotId: "tank",
		title: "THE IRON HEARSE",
		weak: "tanks",
		weakMultiplier: 3,
	},
	{
		epithet: "Bullets Are Its Love Language",
		flavour:
			"A Giant Heavy with a Deflector and a grudge against anything that flies. Rockets do not get far.",
		kit: {
			// The Deflector shoots rockets and grenades out of the air.
			resist: ["soldier", "demoman"],
			uber: {
				class: "medic",
				label: "Revive {goal} teammates as Medic",
				name: "Pocket ÜberCharge",
				stat: "revives",
			},
			voice: {
				uber: [
					{
						by: GRAY,
						line: "Every Heavy needs a Medic, Administrator. Mine has an ÜberCharge.",
					},
				],
				"uber-popped": [
					{
						by: ADMIN,
						line: "Our Medics out-healed theirs. The charge is gone. Shoot it.",
					},
				],
			},
		},
		name: "Deflector Dan",
		phaseLine:
			"It is overheating. Every giant you destroy hits it twice as hard.",
		phaseName: "Barrel Glow",
		robotId: "giant-deflector-heavy",
		title: "DEFLECTOR DAN",
		weak: "giants",
		weakMultiplier: 2,
	},
	{
		epithet: "Practising Medicine Without a License",
		flavour:
			"A Giant Medic who keeps every robot near it in one piece. Gray Mann calls it a health plan.",
		kit: {
			escort: {
				name: "Medic Bot Squad",
				phase: 0,
				sources: ["robots", "giants"],
			},
			secondWind: "Second Opinion",
			voice: {
				escort: [
					{
						by: GRAY,
						line: "The doctor never works alone, gentlemen. Meet the residents.",
					},
				],
				"escort-down": [
					{
						by: ADMIN,
						line: "The interns are scrap. Now the doctor has no one to hide behind.",
					},
				],
				"second-wind": [
					{
						by: GRAY,
						line: "The doctor has seen a second opinion. It disagrees.",
					},
				],
			},
		},
		name: "Doctor Spare Parts",
		phaseLine:
			"It is out of bandages. Every teammate you revive hits it three times as hard.",
		phaseName: "Malpractice",
		robotId: "giant-medic",
		title: "DOCTOR SPARE PARTS",
		weak: "revives",
		weakMultiplier: 3,
	},
	{
		epithet: "Fires First, Reloads Never",
		flavour:
			"A Giant Soldier with its rocket launcher stuck on full auto. Nobody has dared to fix it.",
		kit: {
			critHours: { announced: false, name: "Jammed Launcher" },
			killstreak: { name: "Return Fire", stat: "robotsKilled" },
			voice: {
				"crit-hours": [
					{
						by: ADMIN,
						line: "Its launcher has jammed. You have a window. Do not waste it.",
					},
				],
				killstreak: [
					{
						by: ADMIN,
						line: "It fires without stopping. So can you. Keep it up.",
					},
				],
			},
		},
		name: "Sergeant Salvo",
		phaseLine:
			"Its launcher is jamming. Every wave you clear hits it twice as hard.",
		phaseName: "Jammed",
		robotId: "giant-rapid-fire-soldier",
		title: "SERGEANT SALVO",
		weak: "waves",
		weakMultiplier: 2,
	},
	{
		epithet: "Charges Extra for Delivery",
		flavour:
			"A Giant Soldier that charges every rocket before it fires. You will see it coming. You will not like it.",
		kit: {
			critHours: { announced: true, name: "Short Circuit" },
			voice: {
				"crit-hours": [
					{
						by: ADMIN,
						line: "Its batteries are shorting out, and the charge is going everywhere but its rockets. Hit it now.",
					},
				],
			},
		},
		name: "The Charge Sergeant",
		phaseLine:
			"It is drawing on its spare batteries. Every Sentry Buster you stop hits it three times as hard.",
		phaseName: "Low Battery",
		robotId: "giant-charged-soldier",
		title: "THE CHARGE SERGEANT",
		weak: "busters",
		weakMultiplier: 3,
	},
	{
		epithet: "Grenades, Wholesale",
		flavour:
			"A Giant Demoman with a grenade launcher that never stops. Gray Mann buys the pipes in bulk.",
		kit: {
			components: [
				{ id: "drum-magazine", name: "Drum Magazine", stat: "wavesCleared" },
				{ id: "bellows", name: "Bellows", stat: "bombResets" },
				{ id: "pipe-rack", name: "Pipe Rack", stat: "giantsKilled" },
			],
			counterattack: "Encore",
			voice: {
				counterattack: [
					{
						by: GRAY,
						line: "Nobody left the hall, Administrator, so it played an encore.",
					},
				],
			},
		},
		name: "The Pipe Organ",
		phaseLine:
			"It is out of pipes. Every bomb you reset hits it twice as hard.",
		phaseName: "Out of Tune",
		robotId: "giant-rapid-fire-demoman",
		title: "THE PIPE ORGAN",
		weak: "resets",
		weakMultiplier: 2,
	},
	{
		epithet: "Charging Into Your Spawn",
		flavour:
			"A Giant Demoknight with a sword, a shield and no plan past charging. It has never needed one.",
		kit: {
			killstreak: { name: "Counter-Charge", stat: "damage" },
			// Its shield takes fire and blasts on the chin.
			resist: ["pyro", "soldier", "demoman"],
			voice: {
				killstreak: [
					{
						by: ADMIN,
						line: "It is not the only one who can charge. Keep going.",
					},
				],
			},
		},
		name: "Sir Charge-a-Lot",
		phaseLine:
			"It charged into a wall. Every giant you destroy hits it twice as hard.",
		phaseName: "Dazed",
		robotId: "giant-demoknight",
		title: "SIR CHARGE-A-LOT",
		weak: "giants",
		weakMultiplier: 2,
	},
	{
		epithet: "The Pilot Light Is Always On",
		flavour:
			"A Giant Pyro that sets fire to everything, including the paperwork about the last fire.",
		kit: {
			counterattack: "Rekindled",
			// It airblasts rockets and grenades back where they came from.
			resist: ["soldier", "demoman"],
			voice: {
				counterattack: [
					{
						by: GRAY,
						line: "You let the fire go out, Administrator. It lit it again.",
					},
				],
			},
		},
		name: "The Furnace",
		phaseLine:
			"It is burning through its fuel. Every teammate you revive hits it three times as hard.",
		phaseName: "Burnout",
		robotId: "giant-pyro",
		title: "THE FURNACE",
		weak: "revives",
		weakMultiplier: 3,
	},
	{
		epithet: "Fast, Loud and Full of Bonk",
		flavour:
			"A Super Scout that never stops running and never stops talking. Only one of those is dangerous.",
		kit: {
			killstreak: { name: "Keeping Pace", stat: "robotsKilled" },
			uber: {
				label: "Reset the bomb {goal} times",
				name: "Bonk! Atomic Punch",
				stat: "bombResets",
			},
			voice: {
				uber: [
					{
						by: GRAY,
						line: "It drank a Bonk, gentlemen. Nothing you do will touch it. For now.",
					},
				],
				"uber-faded": [
					{ by: ADMIN, line: "The Bonk wore off. It is just a Scout again." },
				],
			},
		},
		name: "The Fast Talker",
		phaseLine:
			"It is out of breath. Every bomb you reset hits it twice as hard.",
		phaseName: "Winded",
		robotId: "super-scout",
		title: "THE FAST TALKER",
		weak: "resets",
		weakMultiplier: 2,
	},
	{
		epithet: "Punches Above Its Weight Class",
		flavour:
			"A Heavy with steel fists and a steel jaw. It has been hit by every merc on the payroll and is still walking.",
		kit: {
			escort: { name: "Pocket Medic", phase: 1, sources: ["giants", "robots"] },
			secondWind: "Sandvich Break",
			voice: {
				escort: [
					{
						by: GRAY,
						line: "A Heavy without a Medic is a Heavy without a future. It called one.",
					},
				],
				"second-wind": [
					{
						by: GRAY,
						line: "It stopped for a Sandvich, Administrator. It feels much better.",
					},
				],
				"second-wind-stopped": [
					{
						by: ADMIN,
						line: "It reached for its Sandvich and found the lunchbox empty. Good work.",
					},
				],
			},
		},
		name: "Steel Gauntlet",
		phaseLine:
			"Its knuckles are cracking. Every giant you destroy hits it twice as hard.",
		phaseName: "Cracked Knuckles",
		robotId: "steel-gauntlet",
		title: "STEEL GAUNTLET",
		weak: "giants",
		weakMultiplier: 2,
	},
	{
		epithet: "A Sky Full of Rockets",
		flavour:
			"Colonel Barrage fires everything it has, all at once, and then does it again. The sky is not safe.",
		kit: {
			counterattack: "Second Barrage",
			critHours: { announced: true, name: "Reloading" },
			voice: {
				counterattack: [
					{
						by: GRAY,
						line: "A quiet day, Administrator. The Colonel spent it reloading.",
					},
				],
				"crit-hours": [
					{
						by: ADMIN,
						line: "It is reloading. Every hit you land now lands twice. Go.",
					},
				],
			},
		},
		name: "Colonel Barrage",
		phaseLine:
			"It is short on ammunition. Every wave you clear hits it twice as hard.",
		phaseName: "Ceasefire",
		robotId: "colonel-barrage",
		title: "COLONEL BARRAGE",
		weak: "waves",
		weakMultiplier: 2,
	},
	{
		epithet: "Batting Cleanup",
		flavour:
			"A Scout with a bat, a ball and a giant's health bar. It is here to knock you out of the park.",
		kit: {
			killstreak: { name: "Hitting Streak", stat: "robotsKilled" },
			secondWind: "Extra Innings",
			voice: {
				killstreak: [
					{
						by: ADMIN,
						line: "That is a hitting streak, mercenaries. Do not break it.",
					},
				],
				"second-wind": [
					{ by: GRAY, line: "The game is not over, gentlemen. Extra innings." },
				],
			},
		},
		name: "Major League Scout",
		phaseLine:
			"It pulled a hamstring. Every Sentry Buster you stop hits it three times as hard.",
		phaseName: "Rain Delay",
		robotId: "major-league-scout",
		title: "MAJOR LEAGUE SCOUT",
		weak: "busters",
		weakMultiplier: 3,
	},
];
