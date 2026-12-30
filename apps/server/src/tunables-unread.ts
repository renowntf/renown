import {
	DEFAULT_TUNABLES,
	type TunableChange,
	type TunableOverrides,
	tunableChanges,
	type TunableValues,
} from "@renown/game-data";
import { Effect } from "effect";

import { orUnavailable, refuse } from "./http";
import { isRecord } from "./lib/stored-values";
import { readStoredTunables } from "./tunables-store";

// Tunables that are declared but that nothing reads yet: play pays
// BAR_EARNINGS (cosmetics-bars.ts, game-data contract-bars.ts) and the Store
// charges the item's own price. The site and its docs show those same
// constants, so reading one of these on the server alone would make the site
// wrong. Until the site follows too, a save that changes one is refused by
// name, so staff never read "saved" for a number that stays as it is.

type BarSetting = keyof TunableValues["cosmetics"];

export const UNREAD_BAR_SETTINGS: readonly BarSetting[] = [
	"wave",
	"wavesPerRun",
	"dailyContract",
	"weeklyContract",
	"missionContract",
	"seasonContract",
	"extraction",
	"fiveStarClear",
	"tenSeasonLevels",
	"prices",
];

/** Whether a change asks for a value of its own. Going back to the default
 * does not, and neither does taking single prices out. */
function setsValue(key: BarSetting, change: TunableChange): boolean {
	if (key !== "prices") {
		return change.new !== DEFAULT_TUNABLES.cosmetics[key];
	}
	const old = isRecord(change.old) ? change.old : {};
	const next = isRecord(change.new) ? change.new : {};
	return Object.entries(next).some(([id, price]) => price !== old[id]);
}

/**
 * Refuses a save that changes a setting nothing reads. A value that is stored
 * already goes along unchanged, so it never blocks a save of something else.
 */
export const refuseUnreadTunables = Effect.fn("refuseUnreadTunables")(
	function* (tunables: TunableOverrides | undefined) {
		if (tunables === undefined) {
			return;
		}
		const stored = yield* readStoredTunables.pipe(
			orUnavailable("Could not read the saved settings. Nothing was saved.")
		);
		const changes = tunableChanges(stored.tunables, tunables);
		const names = UNREAD_BAR_SETTINGS.filter((key) =>
			changes.some(
				(change) => change.key === `cosmetics.${key}` && setsValue(key, change)
			)
		).map((key) => `cosmetics.${key}`);
		if (names.length > 0) {
			yield* refuse(
				400,
				`Not saved. The game does not use these settings yet: ${names.join(", ")}`
			);
		}
	}
);
