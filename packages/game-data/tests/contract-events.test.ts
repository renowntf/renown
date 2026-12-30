// Every built-in contract counts an event the plugin can credit to a merc:
// the event carries the field the contract reads the merc from, the amount
// it adds and every filter it checks. The fields are TF2's
// (resource/modevents.res) or the plugin's own events.

import { describe, expect, test } from "bun:test";
import {
	type AdminContractDefinition,
	ALWAYS_TRACKED_CONTRACTS,
	CONTRACTS,
	COSMETIC_CATALOG,
} from "../src/index";
import { pluginSource } from "./plugin-source";

/** The fields of each TF2 event a contract can count (modevents.res). */
const TF2_EVENT_FIELDS: Readonly<Record<string, readonly string[]>> = {
	mvm_bomb_carrier_killed: ["level"],
	mvm_bomb_reset_by_player: ["player"],
	mvm_kill_robot_delivering_bomb: ["player"],
	mvm_mission_complete: ["mission"],
	mvm_pickup_currency: ["player", "currency"],
	mvm_sentrybuster_detonate: ["player", "det_x", "det_y", "det_z"],
	mvm_tank_destroyed_by_players: [],
	mvm_wave_complete: ["advanced"],
	npc_hurt: [
		"entindex",
		"health",
		"attacker_player",
		"weaponid",
		"damageamount",
		"crit",
		"boss",
	],
	object_destroyed: [
		"userid",
		"attacker",
		"assister",
		"weapon",
		"weaponid",
		"objecttype",
		"index",
		"was_building",
		"team",
	],
	player_builtobject: ["userid", "object", "index"],
	player_death: [
		"userid",
		"victim_entindex",
		"inflictor_entindex",
		"attacker",
		"weapon",
		"weaponid",
		"damagebits",
		"customkill",
		"assister",
		"weapon_logclassname",
		"death_flags",
		"weapon_def_index",
		"crit_type",
	],
	player_healed: ["patient", "healer", "amount"],
	player_hurt: [
		"userid",
		"health",
		"attacker",
		"damageamount",
		"custom",
		"crit",
		"minicrit",
		"weaponid",
		"bonuseffect",
	],
	revive_player_complete: ["entindex"],
	teamplay_point_captured: ["cp", "cpname", "team", "cappers"],
};

/**
 * The plugin's own events and the filters each understands. The plugin
 * names the mercs it credits itself, so the actor fields do not matter.
 */
const PLUGIN_EVENT_FILTERS: Readonly<Record<string, readonly string[]>> = {
	renown_gauntlet_wave: ["wave"],
	renown_robot_destroyed: [
		"robot",
		"robot_class",
		"robot_icon",
		"giant",
		"boss",
		"wave",
		"wave_index",
		"head_size",
		"side",
		"charge",
	],
	renown_team_objective: ["objective"],
};

/** The plugin's list of the events it raises (contracts_events.inc). */
const OWN_EVENTS = /bool IsRenownOwnEvent\([^)]*\)\s*\{([\s\S]*?)\n\}/;
const OWN_EVENT_NAME = /StrEqual\(eventName, "([a-z_]+)"/g;

/** Filters the plugin checks on the merc or the wave, not on the event. */
const CONTEXT_FILTERS = [
	"player_class",
	"attacker_class",
	"wave",
	"wave_index",
];

/** Why a contract cannot be credited, or "" when it can. */
function creditProblem(contract: AdminContractDefinition): string {
	const event = contract.event ?? "";
	const filters = Object.keys(contract.filters ?? {});
	const plugin = PLUGIN_EVENT_FILTERS[event];
	if (plugin) {
		const unknown = filters.filter(
			(name) => !(plugin.includes(name) || CONTEXT_FILTERS.includes(name))
		);
		return unknown.length > 0 ? `filters ${unknown.join(", ")}` : "";
	}
	const fields = TF2_EVENT_FIELDS[event];
	if (!fields) {
		return `event "${event}"`;
	}
	if (
		contract.actorField !== "all" &&
		!fields.includes(contract.actorField ?? "")
	) {
		return `actor "${contract.actorField}" not in ${event}`;
	}
	if (contract.amountField && !fields.includes(contract.amountField)) {
		return `amount "${contract.amountField}" not in ${event}`;
	}
	const unknown = filters.filter(
		(name) => !(fields.includes(name) || CONTEXT_FILTERS.includes(name))
	);
	return unknown.length > 0
		? `filters ${unknown.join(", ")} not in ${event}`
		: "";
}

const ROWS: readonly AdminContractDefinition[] = [
	...CONTRACTS,
	...ALWAYS_TRACKED_CONTRACTS,
];

describe("contract events", () => {
	test("every built-in and always-tracked contract can be credited", () => {
		const problems = ROWS.flatMap((contract) => {
			const problem = creditProblem(contract);
			return problem ? [`${contract.id}: ${problem}`] : [];
		});
		expect(problems).toEqual([]);
		expect(ROWS.length).toBeGreaterThan(300);
	});

	test("every plugin event above is one the plugin raises", () => {
		// A name the plugin does not raise is hooked as a TF2 event, which
		// fails, and its contracts never count (#287).
		const own =
			pluginSource("contracts_events.inc").match(OWN_EVENTS)?.[1] ?? "";
		const raised = [...own.matchAll(OWN_EVENT_NAME)].map((match) => match[1]);
		expect(raised.length).toBeGreaterThan(5);
		// TF2 sends this one only for a robot that is planting the bomb.
		expect(raised).toContain("mvm_kill_robot_delivering_bomb");
		const missing = Object.keys(PLUGIN_EVENT_FILTERS).filter(
			(event) => !raised.includes(event)
		);
		expect(missing).toEqual([]);
	});

	test("no contract counts an event that names no merc", () => {
		const blind = ROWS.filter(
			(contract) =>
				contract.event === "mvm_tank_destroyed_by_players" ||
				contract.event === "mvm_bomb_carrier_killed" ||
				contract.event === "mvm_sentrybuster_detonate"
		).map((contract) => contract.id);
		expect(blind).toEqual([]);
	});

	test("every contract pays only items the catalog has", () => {
		const catalog = new Set(COSMETIC_CATALOG.map((item) => item.id));
		const missing = ROWS.filter((contract) => {
			const cosmetic = (contract.reward ?? contract.rewards)?.cosmetic ?? "";
			return cosmetic !== "" && !catalog.has(cosmetic);
		}).map((contract) => contract.id);
		expect(missing).toEqual([]);
	});
});
