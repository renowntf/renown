// The Smissmas 2026 season boss: Saint Nickel, 1 December to 5 January, a
// Santa robot who has stolen the presents and turns out
// to be Krampusbot. Five wild mechanics across its phases, in holiday dress
// (see community-goals.ts). Every reward is earned by playing, none is sold,
// none is a Valve item, and none changes how a merc fights.

import {
	ADMIN,
	componentPool,
	counterattackOf,
	critHoursOf,
	GRAY,
	healerEscort,
	killstreakOf,
	openingPhase,
} from "./community-goals-authoring";
import { COMMUNITY_CLASSES } from "./community-goals-counters";
import type { CommunityGoalDefinition } from "./community-goals-definition";
import {
	smissmasOrders,
	smissmasSabotage,
} from "./community-goals-smissmas-orders";
import {
	paced,
	SMISSMAS_SEASON_DAYS,
	SMISSMAS_SEASON_HP,
	SMISSMAS_SEASON_REGEN,
	SMISSMAS_VOTE,
	smissmasSources,
	smissmasTiers,
	smissmasVoice,
} from "./community-goals-smissmas-parts";

export const SMISSMAS_SEASON_GOAL: CommunityGoalDefinition = {
	boss: {
		badges: ["festive/bmoc.webp", "festive/festive-minigun.webp"],
		epithet: "Keeper of the Naughty List",
		flavour:
			"Gray Mann bolted a Santa together out of scrap and spite. It has stolen every present in the Badlands, and it has checked the list twice. Everybody is on it.",
		name: "Saint Nickel",
		robotId: "giant-heavy",
		title: "SAINT NICKEL",
	},
	cadence: "season",
	classWeakPoint: { classes: COMMUNITY_CLASSES, multiplier: 1.5 },
	// A part of the Giant Heavy robot left showing each day: only parts its
	// model really has, since the feed says "The <part> broke!".
	components: componentPool(SMISSMAS_SEASON_HP, 0.006, [
		{
			goal: paced(60, 1, "day"),
			id: "sleigh-runners",
			name: "Minigun",
			stat: "tanksDestroyed",
		},
		{
			goal: paced(400_000, 1, "day"),
			id: "present-sack",
			name: "Ammo Pack",
			stat: "creditsCollected",
		},
		{
			goal: paced(250, 1, "day"),
			id: "jingle-bells",
			name: "Bullet Belts",
			stat: "bombResets",
		},
		{
			goal: paced(600, 1, "day"),
			id: "naughty-list",
			name: "Exhaust Pipe",
			stat: "giantsKilled",
		},
		{
			goal: paced(500, 1, "day"),
			id: "false-beard",
			name: "Jaw Plate",
			stat: "revives",
		},
	]),
	contributorTiers: smissmasTiers(1, 1),
	counterattack: counterattackOf(
		"Midnight Coal Run",
		SMISSMAS_SEASON_HP,
		SMISSMAS_SEASON_DAYS,
		0.01
	),
	critHours: critHoursOf("Smissmas Miracle", 2, true),
	enabled: true,
	endsAt: "2027-01-05T00:00:00.000Z",
	id: "smissmas-2026-saint-nickel",
	maxHp: SMISSMAS_SEASON_HP,
	name: "Smissmas 2026",
	// Holding the streak takes half the hourly pace of damage.
	killstreak: killstreakOf(
		"Smissmas Spirit",
		"damage",
		Math.round((SMISSMAS_SEASON_HP / (SMISSMAS_SEASON_DAYS * 24)) * 0.5),
		0.3
	),
	objectives: { perWeek: 2, pinned: [], pool: smissmasOrders(1, 1) },
	penaltyName: "Coal in every stocking",
	phases: [
		openingPhase("Checking It Twice", "It is making a list. You are on it."),
		{
			armor: 1,
			at: 0.75,
			line: "It bolted on coal plates. Only giants, Tanks and Sentry Busters crack them; until they break, everything else hits for half.",
			name: "Coal Plating",
			plates: {
				hp: 60_000,
				name: "coal plates",
				otherShare: 0.5,
				sources: ["giants", "tanks", "busters"],
			},
			regenMultiplier: 1,
			voice: {
				by: GRAY,
				line: "Coal, Helen. I had it shipped in by the tonne.",
			},
			weakPoints: { tanks: 1.5 },
		},
		{
			armor: 0.85,
			at: 0.5,
			// Elves with Medi Guns: only robots and waves get through to them.
			escort: healerEscort(
				"Elf Medic Brigade",
				["robots", "waves"],
				SMISSMAS_SEASON_HP,
				SMISSMAS_SEASON_REGEN,
				0.02
			),
			line: "Repairs run at double speed and missed orders heal it half again as much. Its giants carry the spare parts: giants hit 1.5 times as hard.",
			name: "Sleigh Overdrive",
			penaltyMultiplier: 1.5,
			regenMultiplier: 2,
			voice: {
				by: ADMIN,
				line: "It is getting faster, mercenaries. You are not.",
			},
			weakPoints: { giants: 1.5 },
		},
		{
			armor: 0.7,
			at: 0.25,
			lastStand: {
				bonus: 2500,
				finalHours: 48,
				name: "Last Stand",
				stat: "missionsCompleted",
			},
			line: "The Santa act is over. It was Krampusbot all along. Heavy armour and triple repairs, but every mission cleared hits twice as hard, and in the last 48 hours each clear lands a Last Stand hit.",
			name: "Krampus Protocol",
			penaltyMultiplier: 1.5,
			regenMultiplier: 3,
			voice: {
				by: GRAY,
				line: "Did you really think Santa was the worst of it?",
			},
			weakPoints: { featured: 2, missions: 2 },
		},
	],
	regenName: "Workshop elves",
	regenPerHour: SMISSMAS_SEASON_REGEN,
	rewards: [
		{
			description: "For every merc who dealt damage, win or lose.",
			id: "smissmas-xp",
			kind: "xp",
			name: "Smissmas bonus: +2,500 XP",
			when: "always",
			who: "everyone",
			xp: 2500,
		},
		{
			description: "On top, if Saint Nickel goes down.",
			id: "smissmas-win-xp",
			kind: "xp",
			name: "Stocking filler: +5,000 XP",
			when: "defeat",
			who: "everyone",
			xp: 5000,
		},
		{
			description:
				"A page in the Collector's Book: Saint Nickel, defeated, with your damage on it.",
			id: "smissmas-trophy",
			kind: "trophy",
			name: "Saint Nickel trophy",
			when: "defeat",
			who: "everyone",
		},
		{
			description: "A title for your profile and the lobby.",
			id: "smissmas-title",
			itemId: "title-naughty-listed",
			kind: "title",
			minDamage: 2500,
			name: "Naughty Listed",
			when: "defeat",
			who: "everyone",
		},
		{
			description: "Down with a week to spare: a title and +5,000 XP.",
			earlyHours: 168,
			id: "smissmas-early",
			itemId: "title-home-for-smissmas",
			kind: "title",
			name: "Home for Smissmas",
			when: "early",
			who: "everyone",
			xp: 5000,
		},
		{
			description:
				"Finish it with 25,000 damage past zero: a profile banner, the sack emptied.",
			id: "smissmas-overkill",
			itemId: "banner-empty-sack",
			kind: "banner",
			name: "Empty Sack banner",
			overkill: 25_000,
			when: "overkill",
			who: "everyone",
		},
		{
			description:
				"It got away with less than a tenth of its health: +2,500 XP for trying.",
			closeShare: 0.1,
			id: "smissmas-close",
			kind: "xp",
			name: "So Close: +2,500 XP",
			when: "close",
			who: "everyone",
			xp: 2500,
		},
		{
			description:
				"For the 25 mercs who hit hardest, win or lose: a nameplate and +5,000 XP.",
			id: "smissmas-top",
			itemId: "nameplate-lump-of-coal",
			kind: "nameplate",
			name: "Lump of Coal nameplate",
			top: 25,
			when: "always",
			who: "top",
			xp: 5000,
		},
	],
	sabotage: { chance: 0.6, pool: smissmasSabotage(1) },
	seed: "smissmas-2026",
	sources: smissmasSources(1, 2),
	startsAt: "2026-12-01T00:00:00.000Z",
	theme: "winter",
	voice: smissmasVoice("Saint Nickel", {
		"component-broken": [
			{
				by: ADMIN,
				line: "A piece of it came off. Return it to sender.",
			},
		],
		counterattack: [
			{
				by: GRAY,
				line: "Nobody came to the workshop today, Helen. My elves delivered the coal themselves.",
			},
		],
		"crit-hours": [
			{
				by: ADMIN,
				line: "A Smissmas miracle: every hit lands double. Do not expect another.",
			},
		],
		escort: [
			{
				by: GRAY,
				line: "Elves with Medi Guns, Administrator. Union rules say they heal for free.",
			},
		],
		"escort-down": [
			{
				by: ADMIN,
				line: "The elves are on the naughty list now. Back to the big one.",
			},
		],
		killstreak: [
			{
				by: ADMIN,
				line: "That is the Smissmas spirit, mercenaries. Do not let it go out.",
			},
		],
		"killstreak-ended": [
			{ by: GRAY, line: "Spirit gone already? It always is by Boxing Day." },
		],
		start: [
			{
				by: GRAY,
				line: "My robot has been to every house in the world tonight, gentlemen. Yours is next.",
			},
			{
				by: ADMIN,
				line: "A giant robot is loose in the workshop. Do something about it.",
			},
		],
	}),
	vote: { hours: 24, pool: SMISSMAS_VOTE },
};
