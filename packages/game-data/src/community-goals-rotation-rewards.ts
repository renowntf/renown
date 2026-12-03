// Community goals rotation: what a rotation boss pays and how its fight goes,
// phase by phase. Rewards follow the money rule: XP, titles, a banner, a
// nameplate and trophies, all earned by playing, none sold, none changes a
// fight. Not re-exported.

import {
	ADMIN,
	GRAY,
	openingPhase,
	weeklyRewards,
} from "./community-goals-authoring";
import type {
	CommunityPhase,
	CommunityReward,
} from "./community-goals-definition";
import type { RotationBoss } from "./community-goals-rotation-config";

export function rotationWeeklyRewards(boss: RotationBoss): CommunityReward[] {
	return weeklyRewards({
		early: {
			description: "Down with three days to spare: +1,000 XP more.",
			hours: 72,
			name: "Ahead of Schedule: +1,000 XP",
			xp: 1000,
		},
		id: "weekly",
		title: {
			itemId: "title-clockwork-crusher",
			minDamage: 2000,
			name: "Clockwork Crusher",
		},
		topXp: 1500,
		trophy: `${boss.name} trophy`,
		winName: "+1,500 XP",
		xpName: "+500 XP",
	});
}

export function rotationSeasonRewards(
	boss: RotationBoss,
	hp: number
): CommunityReward[] {
	const overkill = Math.max(1000, Math.round((hp * 0.02) / 1000) * 1000);
	return [
		{
			description: "For every merc who dealt damage, win or lose.",
			id: "season-xp",
			kind: "xp",
			name: "+2,000 XP",
			when: "always",
			who: "everyone",
			xp: 2000,
		},
		{
			description: `On top, if ${boss.name} goes down.`,
			id: "season-win-xp",
			kind: "xp",
			name: "+4,000 XP",
			when: "defeat",
			who: "everyone",
			xp: 4000,
		},
		{
			description: `A page in the Collector's Book: ${boss.name}, defeated, with your damage on it.`,
			id: "season-trophy",
			kind: "trophy",
			name: `${boss.name} trophy`,
			when: "defeat",
			who: "everyone",
		},
		{
			description: "A title for your profile and the lobby.",
			id: "season-title",
			itemId: "title-gray-manns-nemesis",
			kind: "title",
			minDamage: 10_000,
			name: "Gray Mann's Nemesis",
			when: "defeat",
			who: "everyone",
		},
		{
			description: `Finish it with ${overkill.toLocaleString("en-US")} damage past zero: a profile banner.`,
			id: "season-overkill",
			itemId: "banner-scrap-heap",
			kind: "banner",
			name: "Scrap Heap banner",
			overkill,
			when: "overkill",
			who: "everyone",
		},
		{
			description:
				"It got away with less than a tenth of its health: +2,000 XP for trying.",
			closeShare: 0.1,
			id: "season-close",
			kind: "xp",
			name: "So Close: +2,000 XP",
			when: "close",
			who: "everyone",
			xp: 2000,
		},
		{
			description:
				"For the 25 mercs who hit hardest, win or lose: a nameplate and +4,000 XP.",
			id: "season-top",
			itemId: "nameplate-most-wanted",
			kind: "nameplate",
			name: "Most Wanted nameplate",
			top: 25,
			when: "always",
			who: "top",
			xp: 4000,
		},
	];
}

export function rotationWeeklyPhases(boss: RotationBoss): CommunityPhase[] {
	return [
		openingPhase(
			"Fresh Off the Line",
			"Fresh off Gray Mann's assembly line. Hit it."
		),
		{
			armor: 1,
			at: 0.5,
			line: `${boss.phaseLine} Repairs run half again as fast, and a missed order repairs half again as much.`,
			name: boss.phaseName,
			// Cornered: a missed order now repairs half again as much.
			penaltyMultiplier: 1.5,
			regenMultiplier: 1.5,
			voice: { by: GRAY, line: "It only gets angrier from here, gentlemen." },
			weakPoints: { [boss.weak]: boss.weakMultiplier },
		},
	];
}

export function rotationSeasonPhases(
	boss: RotationBoss,
	hp: number
): CommunityPhase[] {
	return [
		openingPhase(
			"Assembly Line",
			"It walked off the assembly line this morning. It is already angry."
		),
		{
			armor: 1,
			at: 0.7,
			line: "It bolted on armour plates. Only giants, Tanks and Sentry Busters crack them; until they break, everything else hits for 60%.",
			name: "Reinforced Plating",
			plates: {
				hp: Math.round(hp * 0.05),
				name: "armour plates",
				otherShare: 0.6,
				sources: ["giants", "tanks", "busters"],
			},
			regenMultiplier: 1,
			voice: {
				by: GRAY,
				line: "Plating, Administrator. Mann Co. steel, as it happens.",
			},
		},
		{
			armor: 0.85,
			at: 0.4,
			line: `${boss.phaseLine} Repairs run double and missed orders heal it half again as much.`,
			name: boss.phaseName,
			penaltyMultiplier: 1.5,
			regenMultiplier: 2,
			voice: {
				by: ADMIN,
				line: "It is getting faster, mercenaries. You are not.",
			},
			weakPoints: { [boss.weak]: boss.weakMultiplier },
		},
		{
			armor: 0.75,
			at: 0.15,
			lastStand: {
				bonus: 1000,
				finalHours: 48,
				name: "Last Stand",
				stat: "missionsCompleted",
			},
			line: "It is falling apart and fighting dirty. Heavy armour and fast repairs, but every mission cleared hits half again as hard, and in the last 48 hours each clear lands a Last Stand hit.",
			name: "Last Stand",
			penaltyMultiplier: 1.5,
			regenMultiplier: 2.5,
			voice: { by: GRAY, line: "You have not won yet, gentlemen." },
			weakPoints: { featured: 1.5, missions: 1.5 },
		},
	];
}
