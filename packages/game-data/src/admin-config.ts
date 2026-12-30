// What Admin configures (maps, missions, contracts, season, tunables) and
// its built-in defaults. The config in force on a date is in
// admin-config-resolve.ts.

import { AOT_ROUTES } from "./aot-routes";
import { type BirthdayConfig, DEFAULT_BIRTHDAY_CONFIG } from "./birthdays";
import type { CommunityGoalDefinition } from "./community-goals";
import type { AdminContractDefinition } from "./contract-types";
import { CONTRACTS } from "./contracts";
import type { FeaturedBonusEvent } from "./featured-event";
import { MAPS } from "./maps";
import { MVM_MISSIONS } from "./mvm-missions";
import { SEASON_PASS_REWARDS, type SeasonPassReward } from "./pass-rewards";
import type { PlaylistId } from "./playlist-ids";
import type { PlaylistOverrides } from "./playlist-overrides";
import { DEFAULT_SEASON, type SeasonConfig } from "./season-config";
import { MASTERY_CONTRACTS, SEASON_CONTRACTS } from "./season-contracts";
import type { BossOverrides } from "./tunables-bosses-types";
import type { TunableOverrides } from "./tunables-fields";

export interface OperationConfig {
	dailyExpeditionCount: number;
	maxPlayers: number;
	minPlayers: number;
	rotationPool: "aot" | "mixed" | "stock";
	weeklyMissionCount: number;
}

export interface RenownAdminConfig {
	/** Birthdays (birthdays.ts); absent means on, TF2's party by the date. */
	birthdays?: BirthdayConfig;
	/** Admin's boss fights by boss id (tunables-bosses.ts). */
	bossOverrides?: BossOverrides;
	/** Community goals (community-goals.ts) in place of the defaults;
	 * absent means DEFAULT_COMMUNITY_GOALS. The rotation fills any time
	 * none of them covers. */
	communityGoals?: readonly CommunityGoalDefinition[];
	contracts: readonly AdminContractDefinition[];
	/** Season lineup maps (season-community-maps.ts) Admin switched off;
	 * absent means none. */
	disabledMapIds?: readonly string[];
	/** Season lineup missions Admin switched off; absent means none. */
	disabledMissionIds?: readonly string[];
	enabledAotRouteIds: readonly string[];
	enabledMapIds: readonly string[];
	enabledMissionIds: readonly string[];
	/** Playlists shown and served; empty or absent means all of them. */
	enabledPlaylistIds?: readonly PlaylistId[];
	featuredEvent: FeaturedBonusEvent | null;
	mapContracts: Readonly<Record<string, readonly string[]>>;
	masteryContracts: readonly AdminContractDefinition[];
	operation: OperationConfig;
	/** Staff edits to single playlist windows (playlist-overrides.ts), kept
	 * apart from this config (the API's renown_playlist_overrides) and added
	 * when it is read; absent means none. */
	playlistOverrides?: PlaylistOverrides;
	season: SeasonConfig;
	seasonContracts: readonly AdminContractDefinition[];
	seasonPassRewards: readonly SeasonPassReward[];
	/** Admin's tunables by section and key (tunables.ts); absent means the
	 * built-in values. */
	tunables?: TunableOverrides;
}

/** The lists that read as the built-in ones when they are empty, by the name
 * the Season pages give them. */
const NEVER_EMPTY = {
	contracts: "Mission contracts",
	enabledAotRouteIds: "AOT routes",
	enabledMapIds: "Maps in rotation",
	enabledMissionIds: "Missions",
	masteryContracts: "Mastery contracts",
	seasonContracts: "Season contracts",
	seasonPassRewards: "Season pass rewards",
} as const satisfies Partial<Record<keyof RenownAdminConfig, string>>;

const NO_AOT =
	" To keep AOT routes out of the rotation, set the rotation pool on Playlists to Stock MvM first.";

/** The list that keeps a config from being saved because it is empty, in
 * words, or null. A list that is left out is fine. */
export function emptyAdminListProblem(config: object): string | null {
	const lists = config as Readonly<Record<string, unknown>>;
	for (const [key, name] of Object.entries(NEVER_EMPTY)) {
		const list = lists[key];
		if (Array.isArray(list) && list.length === 0) {
			return `${name}: the list is empty. Keep at least one in it, because an empty list brings the built-in list back.${
				key === "enabledAotRouteIds" ? NO_AOT : ""
			}`;
		}
	}
	return null;
}

export const DEFAULT_OPERATION_CONFIG: OperationConfig = {
	dailyExpeditionCount: 2,
	maxPlayers: 6,
	minPlayers: 1,
	rotationPool: "mixed",
	weeklyMissionCount: 5,
};

export const DEFAULT_ADMIN_CONFIG: RenownAdminConfig = {
	birthdays: DEFAULT_BIRTHDAY_CONFIG,
	contracts: CONTRACTS,
	enabledAotRouteIds: AOT_ROUTES.map((route) => route.id),
	enabledMapIds: MAPS.map((map) => map.id),
	enabledMissionIds: [
		...MVM_MISSIONS.map((mission) => mission.popfile),
		...AOT_ROUTES.map((route) => route.popfile),
	],
	featuredEvent: null,
	mapContracts: Object.fromEntries(
		MAPS.map((map) => [
			map.id,
			CONTRACTS.filter((contract) => contract.mapId === map.id).map(
				(contract) => contract.id
			),
		])
	),
	masteryContracts: MASTERY_CONTRACTS,
	operation: DEFAULT_OPERATION_CONFIG,
	season: DEFAULT_SEASON,
	seasonContracts: SEASON_CONTRACTS,
	seasonPassRewards: SEASON_PASS_REWARDS,
};
