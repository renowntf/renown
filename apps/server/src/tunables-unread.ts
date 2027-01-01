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
// wrong. Until whatever a setting is for reads it, a save that changes one is
// refused by name, so staff never read "saved" for a number that stays as it
// is.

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

type SettingKey = {
	[Section in keyof TunableValues]: `${Section}.${Extract<keyof TunableValues[Section], string>}`;
}[keyof TunableValues];

/** The rest: the game servers are sent most of these, but their plugins have
 * the numbers built in. A setting that a plugin starts to read leaves here. */
export const UNREAD_SETTINGS: readonly SettingKey[] = [
	...UNREAD_BAR_SETTINGS.map((key) => `cosmetics.${key}` as const),
	"dailyDuty.bannerXpPercent",
	"party.bigSquadTeamSize",
	"party.blitzMaxPlayers",
	"party.eliteMaxPlayers",
	"party.eliteMinPlayers",
	"party.missionsMaxPlayers",
	"party.stockTeamSize",
	"plugin.advertLines",
	"plugin.advertsAlchemy",
	"plugin.advertsEnabled",
	"plugin.advertsInterval",
	"plugin.afkMinutes",
	"plugin.afkMinutesExpeditions",
	"plugin.chatTitles",
	"plugin.extractionEnabled",
	"plugin.extractionEvery",
	"plugin.extractionSeconds",
	"plugin.extractionWindow",
	"plugin.weaponMastery",
	"robotTiers.dropChance",
	"robotTiers.gradeSplit",
	"robotTiers.health",
	"robotTiers.maxGiantHealth",
	"robotTiers.maxGiantScale",
	"robotTiers.maxScale",
	"robotTiers.modes",
	"robotTiers.perMilleCap",
	"robotTiers.perMilleStart",
	"robotTiers.perMilleStep",
	"robotTiers.scale",
	"robotTiers.xp",
	"seasons.resetPassLevel",
	"smissmas.hatPassLevel",
	"smissmas.year",
];

function defaultOf(key: SettingKey): unknown {
	const [section = "", field = ""] = key.split(".");
	const values = DEFAULT_TUNABLES as unknown as Record<
		string,
		Record<string, unknown>
	>;
	return values[section]?.[field];
}

/** Whether a change asks for a value of its own. Going back to the default
 * does not, and neither does taking single prices out. */
function setsValue(key: SettingKey, change: TunableChange): boolean {
	if (key !== "cosmetics.prices") {
		return JSON.stringify(change.new) !== JSON.stringify(defaultOf(key));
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
		const names = UNREAD_SETTINGS.filter((key) =>
			changes.some((change) => change.key === key && setsValue(key, change))
		);
		if (names.length > 0) {
			yield* refuse(
				400,
				`Not saved. The game does not use these settings yet: ${names.join(", ")}`
			);
		}
	}
);
