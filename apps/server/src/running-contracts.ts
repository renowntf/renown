import {
	effectiveTunables,
	normalizeAdminContract,
	type RenownAdminConfig,
} from "@renown/game-data";

import { isRunningPeriod } from "./contract-payout-period";
import { bestServerContracts, type SharedContract } from "./contract-share";
import { gameServerContracts } from "./smissmas-store";
import { seasonInForce } from "./tunables-store";

/**
 * Each contract's best count on a merc's game servers, as the site shows it:
 * only of the day, week or season that runs at `now`. The cadence is the one
 * in the list the game servers track; a contract that is not in it keeps its
 * count.
 */
export function runningContracts(
	rows: readonly unknown[],
	config: RenownAdminConfig,
	now: Date
): SharedContract[] {
	const cadences = new Map<string, string>();
	for (const entry of gameServerContracts(config, now)) {
		const { cadence, id } = normalizeAdminContract(entry);
		cadences.set(id, cadence);
	}
	const season = effectiveTunables(config).seasons.resetContracts
		? seasonInForce(config, now).number
		: null;
	return bestServerContracts(rows, (id, period) =>
		isRunningPeriod(cadences.get(id) ?? "", period, now, season)
	);
}
