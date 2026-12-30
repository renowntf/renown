// What game servers get of the admin tunables: one flat object in their
// sync answer, applied over their cvars.

import type { TunableOverrides, TunableValues } from "./tunables-fields";
import { smissmasOn } from "./tunables-seasons";
import { tunableKeysSet } from "./tunables-values";

/**
 * The game server's part, flat, as the sync answer carries it under
 * `tunables`. `set` lists the fields an admin set: the plugin applies those
 * over its cvars and keeps its cvars for the rest.
 */
export interface PluginTunables {
	advertLines: readonly string[];
	advertsAlchemy: boolean;
	advertsEnabled: boolean;
	advertsInterval: number;
	afkMinutes: number;
	afkMinutesExpeditions: number;
	bannerXpPercent: number;
	bigSquadTeamSize: number;
	blitzMaxPlayers: number;
	chatTitles: boolean;
	eliteMaxPlayers: number;
	eliteMinPlayers: number;
	expeditionsMaxPlayers: number;
	extractionEnabled: boolean;
	extractionEvery: number;
	extractionSeconds: number;
	extractionWindow: number;
	missionsMaxPlayers: number;
	playXpAfkShare: number;
	playXpGiantAssist: number;
	playXpGiantKill: number;
	playXpPlayerAssist: number;
	playXpPlayerKill: number;
	playXpRobotAssist: number;
	playXpRobotKill: number;
	playXpTime: number;
	seasonResetContracts: boolean;
	seasonResetPassLevel: boolean;
	seasonResetXp: boolean;
	set: readonly string[];
	smissmas: string;
	smissmasHatPassLevel: number;
	smissmasOn: boolean;
	stockTeamSize: number;
	tierDropChance: readonly number[];
	tierGradeSplit: readonly number[];
	tierHealth: readonly number[];
	tierMaxGiantHealth: number;
	tierMaxGiantScale: number;
	tierMaxScale: number;
	tierModes: readonly string[];
	tierPerMilleCap: number;
	tierPerMilleStart: number;
	tierPerMilleStep: number;
	tierScale: readonly number[];
	tierXp: readonly number[];
	weaponMastery: boolean;
}

/** Plugin field name to the tunable it comes from. */
const PLUGIN_SOURCES: Readonly<
	Record<Exclude<keyof PluginTunables, "set" | "smissmasOn">, string>
> = {
	advertLines: "plugin.advertLines",
	advertsAlchemy: "plugin.advertsAlchemy",
	advertsEnabled: "plugin.advertsEnabled",
	advertsInterval: "plugin.advertsInterval",
	afkMinutes: "plugin.afkMinutes",
	afkMinutesExpeditions: "plugin.afkMinutesExpeditions",
	bannerXpPercent: "dailyDuty.bannerXpPercent",
	bigSquadTeamSize: "party.bigSquadTeamSize",
	blitzMaxPlayers: "party.blitzMaxPlayers",
	chatTitles: "plugin.chatTitles",
	eliteMaxPlayers: "party.eliteMaxPlayers",
	eliteMinPlayers: "party.eliteMinPlayers",
	expeditionsMaxPlayers: "party.expeditionsMaxPlayers",
	extractionEnabled: "plugin.extractionEnabled",
	extractionEvery: "plugin.extractionEvery",
	extractionSeconds: "plugin.extractionSeconds",
	extractionWindow: "plugin.extractionWindow",
	missionsMaxPlayers: "party.missionsMaxPlayers",
	playXpAfkShare: "playXp.afkShare",
	playXpGiantAssist: "playXp.giantAssist",
	playXpGiantKill: "playXp.giantKill",
	playXpPlayerAssist: "playXp.playerAssist",
	playXpPlayerKill: "playXp.playerKill",
	playXpRobotAssist: "playXp.robotAssist",
	playXpRobotKill: "playXp.robotKill",
	playXpTime: "playXp.time",
	seasonResetContracts: "seasons.resetContracts",
	seasonResetPassLevel: "seasons.resetPassLevel",
	seasonResetXp: "seasons.resetXp",
	smissmas: "smissmas.theme",
	smissmasHatPassLevel: "smissmas.hatPassLevel",
	stockTeamSize: "party.stockTeamSize",
	tierDropChance: "robotTiers.dropChance",
	tierGradeSplit: "robotTiers.gradeSplit",
	tierHealth: "robotTiers.health",
	tierMaxGiantHealth: "robotTiers.maxGiantHealth",
	tierMaxGiantScale: "robotTiers.maxGiantScale",
	tierMaxScale: "robotTiers.maxScale",
	tierModes: "robotTiers.modes",
	tierPerMilleCap: "robotTiers.perMilleCap",
	tierPerMilleStart: "robotTiers.perMilleStart",
	tierPerMilleStep: "robotTiers.perMilleStep",
	tierScale: "robotTiers.scale",
	tierXp: "robotTiers.xp",
	weaponMastery: "plugin.weaponMastery",
};

/** The plugin's field names, for the handoff and the tests. */
export const PLUGIN_TUNABLE_FIELDS: readonly string[] = [
	...Object.keys(PLUGIN_SOURCES),
	"smissmasOn",
	"set",
].sort();

/** The values a game server applies, from the effective values. */
export function pluginTunables(
	values: TunableValues,
	overrides: TunableOverrides | null | undefined,
	now: Date | number = Date.now()
): PluginTunables {
	const flat = values as unknown as Record<string, Record<string, unknown>>;
	const setKeys = new Set(tunableKeysSet(overrides));
	const out: Record<string, unknown> = {};
	const set: string[] = [];
	for (const [name, source] of Object.entries(PLUGIN_SOURCES)) {
		const [section, key] = source.split(".") as [string, string];
		out[name] = flat[section]?.[key];
		if (setKeys.has(source)) {
			set.push(name);
		}
	}
	out.smissmasOn = smissmasOn(values, now);
	if (
		set.includes("smissmas") ||
		setKeys.has("smissmas.startDate") ||
		setKeys.has("smissmas.endDate")
	) {
		set.push("smissmasOn");
	}
	out.set = set.sort();
	return out as unknown as PluginTunables;
}
