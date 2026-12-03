// The admin config in force on a date: Admin's values over the defaults,
// with the Workshop contracts and the season's community maps added. Used
// by the schedule modules, not part of the public API.

import { DEFAULT_ADMIN_CONFIG, type RenownAdminConfig } from "./admin-config";
import type { SeasonConfig } from "./season-config";
import { withSeasonCommunityMaps } from "./season-community-maps";
import { resolveSeason } from "./season-schedule";
import { seasonScheduleWith } from "./tunables-seasons";
import { effectiveTunables } from "./tunables-values";
import { withWorkshopContracts } from "./workshop";

/** The season in force at `date` under the config's own schedule. */
export function configSeasonAt(
	config: Pick<RenownAdminConfig, "season" | "tunables">,
	date: Date
): SeasonConfig {
	return resolveSeason(
		config.season,
		date,
		seasonScheduleWith(effectiveTunables(config), config.tunables)
	);
}

export function resolveAdminConfig(
	config: Partial<RenownAdminConfig> | undefined,
	date: Date
): RenownAdminConfig {
	const base = DEFAULT_ADMIN_CONFIG;
	const resolved: RenownAdminConfig = {
		...base,
		...config,
		contracts: withWorkshopContracts(
			config?.contracts ?? base.contracts,
			config?.enabledMapIds ?? base.enabledMapIds,
			config?.enabledMissionIds ?? base.enabledMissionIds
		),
		duckPassRewards: config?.duckPassRewards ?? base.duckPassRewards,
		enabledAotRouteIds: config?.enabledAotRouteIds ?? base.enabledAotRouteIds,
		enabledMapIds: config?.enabledMapIds ?? base.enabledMapIds,
		enabledMissionIds: config?.enabledMissionIds ?? base.enabledMissionIds,
		mapContracts: config?.mapContracts ?? base.mapContracts,
		masteryContracts: config?.masteryContracts ?? base.masteryContracts,
		operation: { ...base.operation, ...config?.operation },
		season: config?.season ?? base.season,
		seasonContracts: config?.seasonContracts ?? base.seasonContracts,
		seasonPassRewards: config?.seasonPassRewards ?? base.seasonPassRewards,
	};
	// The season's community maps join Admin's lists (season-community-maps.ts).
	return withSeasonCommunityMaps(
		resolved,
		configSeasonAt(resolved, date),
		date
	);
}
