// A merc's public profile: badges, spells, tokens and the stats they show.

import type { GameModeId } from "./modes";
import type { StatKey } from "./player-stats";
import type { SpellId } from "./spells";

export interface ProfileStatDisplay {
	key: StatKey;
	label: string;
	requirement: string;
	unlocked: boolean;
}

export interface ProfileSnapshot {
	badges: readonly string[];
	currentActivity: {
		serverId: string;
		serverLabel: string;
		mapId: string;
		mode: GameModeId;
		mission: string;
		status: string;
	} | null;
	displayName: string;
	equippedSpell: SpellId | null;
	/** The Workshop maps the merc made (workshop-creators.ts), for their own
	 *  copy of each stamp. Absent for everybody who made none. */
	madeMaps?: readonly string[];
	online: boolean;
	ownedSpellItems: readonly string[];
	spellTokens: readonly SpellId[];
	/** The merc's first day with Renown, ISO, for the Years of service badge
	 *  (service-badges.ts). Absent until the API sends it. */
	serviceSince?: string;
	statDisplays: readonly ProfileStatDisplay[];
	title: string;
	/**
	 * Upgrade tokens the player holds, as the game server last reported them.
	 * The key is `class:<tier>:<class>` or `weapon:<tier>:<slot>`, for example
	 * `class:freelance:soldier`. Only tokens the player has are listed.
	 */
	tokens: Readonly<Record<string, number>>;
}

export const DEFAULT_PROFILE: ProfileSnapshot = {
	badges: [],
	currentActivity: null,
	displayName: "Unlinked merc",
	equippedSpell: null,
	online: false,
	ownedSpellItems: [],
	spellTokens: [],
	statDisplays: [
		{
			key: "robotsKilled",
			label: "Robots destroyed",
			requirement: "Career default",
			unlocked: true,
		},
		{
			key: "bestWave",
			label: "Best Expedition wave",
			requirement: "Reach wave 10",
			unlocked: true,
		},
		{
			key: "timePlayedSeconds",
			label: "Time in the field",
			requirement: "Career default",
			unlocked: true,
		},
		{
			key: "revives",
			label: "Mercs revived",
			requirement: "Career default",
			unlocked: true,
		},
		{
			key: "bossDamage",
			label: "Boss damage",
			requirement: "Complete 1 Mission",
			unlocked: true,
		},
		{
			key: "giantsKilled",
			label: "Giants defeated",
			requirement: "Career default",
			unlocked: true,
		},
		{
			key: "creditsCollected",
			label: "Credits secured",
			requirement: "Career default",
			unlocked: true,
		},
		{
			key: "missionsCompleted",
			label: "Missions cleared",
			requirement: "Clear 25 Missions",
			unlocked: false,
		},
		{
			key: "captures",
			label: "Captures",
			requirement: "Complete the AOT contract",
			unlocked: false,
		},
	],
	title: "Recruit",
	tokens: {},
};
