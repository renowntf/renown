import { describe, expect, test } from "bun:test";

import {
	type AdminContractDefinition,
	ALWAYS_TRACKED_CONTRACTS,
	CLASS_MASTERY,
	CONTRACTS,
	COSMETIC_CATALOG,
	type ContractEventFields,
	DEFAULT_ADMIN_CONFIG,
	MASTERY_CONTRACTS,
	MASTERY_SERVER_CONTRACTS,
	MAX_SERVER_CONTRACTS,
	ROBOT_DESTROYED_EVENT,
	SEASON_CONTRACTS,
	SEASON_SERVER_CONTRACTS,
	SMISSMAS_CONTRACTS,
	STAT_KEY_EVENTS,
	WORKSHOP_MISSIONS,
	withGameServerContracts,
} from "../src/index";
import { defined, pluginSource } from "./plugin-source";

// The season board and the weapon mastery contracts count on game servers:
// each row names an event the plugin hooks or raises, credits a merc that
// event names, and is on the list every game server tracks.

/**
 * The fields of the TF2 events these rows count, from TF2's
 * resource/modevents.res, and what each merc field holds: a user id or a
 * client index.
 */
const TF2_EVENTS: Readonly<
	Record<string, Readonly<Record<string, "index" | "userid" | "value">>>
> = {
	mvm_bomb_reset_by_player: { player: "index" },
	mvm_mission_complete: { mission: "value" },
	mvm_pickup_currency: { currency: "value", player: "index" },
	mvm_wave_complete: { advanced: "value" },
	npc_hurt: {
		attacker_player: "userid",
		boss: "value",
		crit: "value",
		damageamount: "value",
		entindex: "value",
		health: "value",
		weaponid: "value",
	},
	object_destroyed: {
		assister: "userid",
		attacker: "userid",
		index: "value",
		objecttype: "value",
		team: "value",
		userid: "userid",
		was_building: "value",
		weapon: "value",
		weaponid: "value",
	},
	player_builtobject: { index: "value", object: "value", userid: "userid" },
	player_death: {
		assister: "userid",
		attacker: "userid",
		customkill: "value",
		death_flags: "value",
		userid: "userid",
		weapon: "value",
		weapon_def_index: "value",
		weaponid: "value",
	},
	player_healed: { amount: "value", healer: "userid", patient: "userid" },
	player_hurt: {
		attacker: "userid",
		custom: "value",
		damageamount: "value",
		health: "value",
		userid: "userid",
		weaponid: "value",
	},
	revive_player_complete: { entindex: "index" },
};

const MATCH = pluginSource("contracts_match.inc");
const EVENTS = pluginSource("contracts_events.inc");
const INDEX = pluginSource("contracts_index.inc");
const ROBOTS = pluginSource("robots_counts.inc");

/** The filters MatchesRenownRobotContract reads off a destroyed robot. */
const ROBOT_FILTERS = new Set(
	[
		...ROBOTS.matchAll(
			/StrEqual\(g_ContractFilterFields\[contract\]\[filter\], "([a-z_]+)"/g
		),
	].map((match) => match[1])
);

/** The most options one "a|b|c" filter value can have (MatchesText). */
const MAX_OPTIONS = Number(
	MATCH.match(/char options\[(\d+)\]\[\d+\];/)?.[1] ?? Number.NaN
);
const FILTER_VALUE_LENGTH = Number(
	defined(pluginSource("common.inc"), "RENOWN_CONTRACT_FILTER_VALUE_LENGTH")
);
const MAX_FILTERS = Number(
	defined(pluginSource("common.inc"), "RENOWN_MAX_CONTRACT_FILTERS")
);

/** The class ids a player_class filter can name. */
const CLASS_IDS = new Set<string>(CLASS_MASTERY.map((entry) => entry.id));

/** Everything wrong with one row's event fields, as the plugin reads them. */
function pluginProblems(fields: ContractEventFields): string[] {
	const problems: string[] = [];
	const filters = Object.entries(fields.filters);
	if (filters.length > MAX_FILTERS) {
		problems.push(`${filters.length} filters`);
	}
	for (const [field, value] of filters) {
		if (value.length >= FILTER_VALUE_LENGTH) {
			problems.push(`${field} is too long`);
		}
		if (value.split("|").length > MAX_OPTIONS) {
			problems.push(`${field} has too many options`);
		}
		if (field === "player_class") {
			if (!INDEX.includes(`StrEqual(field, "${field}", false)`)) {
				problems.push("the plugin has no player_class filter");
			}
			for (const option of value.split("|")) {
				if (!CLASS_IDS.has(option)) {
					problems.push(`no class ${option}`);
				}
			}
		}
	}
	if (fields.event === ROBOT_DESTROYED_EVENT) {
		// Raised by the plugin, which credits the killer, the assister and
		// every merc who hit the robot, so the actor fields are not read.
		if (!EVENTS.includes(`StrEqual(eventName, "${fields.event}", false)`)) {
			problems.push("the plugin does not raise the robot event");
		}
		if (fields.amountField !== "") {
			problems.push("the robot event counts one a robot");
		}
		for (const [field] of filters) {
			if (field !== "player_class" && !ROBOT_FILTERS.has(field)) {
				problems.push(`the robot event has no ${field}`);
			}
		}
		return problems;
	}
	const known = TF2_EVENTS[fields.event];
	if (!known) {
		return [...problems, `no TF2 event ${fields.event}`];
	}
	if (fields.actorField === "all") {
		if (fields.actorType !== "auto") {
			problems.push("all is credited as auto");
		}
	} else if (known[fields.actorField] !== fields.actorType) {
		problems.push(
			`${fields.actorField} is not a ${fields.actorType} of ${fields.event}`
		);
	}
	if (fields.amountField !== "" && known[fields.amountField] !== "value") {
		problems.push(`${fields.event} has no amount ${fields.amountField}`);
	}
	for (const [field] of filters) {
		if (field !== "player_class" && !known[field]) {
			problems.push(`${fields.event} has no field ${field}`);
		}
	}
	return problems;
}

function eventFields(row: AdminContractDefinition): ContractEventFields {
	return {
		actorField: row.actorField ?? "",
		actorType:
			row.actorType === "team" || row.actorType === undefined
				? "auto"
				: row.actorType,
		amountField: row.amountField ?? "missing",
		event: row.event ?? "",
		filters: row.filters ?? {},
	};
}

const SERVER_ROWS = [...SEASON_SERVER_CONTRACTS, ...MASTERY_SERVER_CONTRACTS];

describe("stat key events", () => {
	test("every stat key's event is one the plugin can credit", () => {
		for (const [statKey, fields] of Object.entries(STAT_KEY_EVENTS)) {
			expect([statKey, pluginProblems(fields)]).toEqual([statKey, []]);
			// Room for the class and weapon filters a mastery row adds.
			expect(Object.keys(fields.filters).length).toBeLessThanOrEqual(
				MAX_FILTERS - 2
			);
		}
	});

	test("the plugin's merc class filter and option limits are read", () => {
		expect(MAX_OPTIONS).toBeGreaterThan(1);
		expect(FILTER_VALUE_LENGTH).toBeGreaterThan(1);
		expect(MAX_FILTERS).toBeGreaterThan(1);
		expect(ROBOT_FILTERS.has("robot")).toBe(true);
		expect(ROBOT_FILTERS.has("giant")).toBe(true);
	});
});

describe("season board and weapon mastery on game servers", () => {
	test("every row has an event, actor and filters the plugin can credit", () => {
		expect(SEASON_SERVER_CONTRACTS).toHaveLength(SEASON_CONTRACTS.length);
		expect(MASTERY_SERVER_CONTRACTS).toHaveLength(MASTERY_CONTRACTS.length);
		for (const row of SERVER_ROWS) {
			expect([row.id, pluginProblems(eventFields(row))]).toEqual([row.id, []]);
			expect(row.mode).toBe("any");
			expect(row.map).toBe("any");
			expect(row.mission).toBe("any");
			expect(row.target).toBe(row.goal);
			// The plugin keeps a display name in 96 characters, an id in 96.
			expect((row.displayName ?? "").length).toBeLessThan(96);
			expect((row.id ?? "").length).toBeLessThan(96);
		}
	});

	test("each server row is the site's contract under the same id and goal", () => {
		for (const contract of [...SEASON_CONTRACTS, ...MASTERY_CONTRACTS]) {
			const row = SERVER_ROWS.find((entry) => entry.id === contract.id);
			expect(row?.goal).toBe(contract.goal);
			expect(row?.statKey).toBe(contract.statKey);
			expect(row?.reward).toEqual(contract.reward);
			expect(STAT_KEY_EVENTS[contract.statKey]?.event).toBe(row?.event);
		}
		const site = DEFAULT_ADMIN_CONFIG.seasonContracts.map((entry) => entry.id);
		expect(site).toEqual(SEASON_CONTRACTS.map((contract) => contract.id));
	});

	test("every weapon mastery row counts its own weapon as its own class", () => {
		for (const contract of MASTERY_CONTRACTS) {
			const row = MASTERY_SERVER_CONTRACTS.find(
				(entry) => entry.id === contract.id
			);
			expect(row?.filters?.player_class).toBe(contract.className.toLowerCase());
			if (row?.event === "player_death") {
				expect(row.filters?.weapon).toBeTruthy();
			}
			// Contract XP is paid from the reward (contract-payout-store.ts).
			expect(contract.reward.bonusXp).toBe(contract.bonusXp);
			expect(contract.bonusXp).toBeGreaterThan(0);
		}
	});

	test("the game server list has every one of them, and fits", () => {
		const list = withGameServerContracts(DEFAULT_ADMIN_CONFIG.contracts);
		const ids = new Set(list.map((row) => row.id));
		expect(ids.size).toBe(list.length);
		for (const contract of [...SEASON_CONTRACTS, ...MASTERY_CONTRACTS]) {
			expect(ids.has(contract.id)).toBe(true);
		}
		for (const row of SERVER_ROWS) {
			expect(ALWAYS_TRACKED_CONTRACTS).toContain(row);
		}
		// With every Workshop mission and the Smissmas contracts on.
		expect(
			list.length + WORKSHOP_MISSIONS.length + SMISSMAS_CONTRACTS.length
		).toBeLessThanOrEqual(MAX_SERVER_CONTRACTS);
	});

	test("the medals the catalog earns from season contracts can progress", () => {
		const tracked = new Set(SEASON_SERVER_CONTRACTS.map((row) => row.id));
		for (const id of [
			"season-final-score",
			"season-tank-buster",
			"season-buster-duty",
		]) {
			expect(tracked.has(id)).toBe(true);
		}
	});
});

describe("contract rewards", () => {
	test("no contract pays a cosmetic outside the catalog", () => {
		const catalog = new Set(COSMETIC_CATALOG.map((item) => item.id));
		for (const contract of [
			...SEASON_CONTRACTS,
			...MASTERY_CONTRACTS,
			...SMISSMAS_CONTRACTS,
			...CONTRACTS,
			...ALWAYS_TRACKED_CONTRACTS.map((row) => ({
				id: row.id,
				reward: row.reward ?? row.rewards,
			})),
		]) {
			const cosmetic = contract.reward?.cosmetic ?? "";
			expect([contract.id, cosmetic === "" || catalog.has(cosmetic)]).toEqual([
				contract.id,
				true,
			]);
		}
	});
});
