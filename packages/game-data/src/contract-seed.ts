// The plugin's first-boot contract files (game/tf/addons/sourcemod/configs),
// written from game-data so they hold the same rows as the list the API
// sends: renown_contracts.seed.cfg (the built-in dailies, weeklies, team
// objectives and season board) and renown_mvm_contracts.seed.cfg (the AOT
// route, stock mission and stock map contracts, and every class, charged
// robot and weapon mastery). The plugin reads them in contracts.inc: the first only into an
// empty list (SeedContractsIfEmpty), the second on every load, adding the rows
// the list lacks (SeedMissingMvmContracts). So a game server that never got
// the API's list still counts every mastery, and sends it once the API
// answers. Write them with: bun tools/generate-mvm-contract-seed.ts

import {
	CHARGE_MASTERY_CONTRACTS,
	CLASS_MASTERY_CONTRACTS,
} from "./class-mastery-contracts";
import type { AdminContractDefinition } from "./contract-types";
import {
	AOT_POOL_ROUTE_CONTRACTS,
	AOT_ROUTE_CONTRACTS,
	CONTRACTS,
} from "./contracts";
import {
	MVM_MAP_CONTRACTS,
	MVM_MISSION_CONTRACTS,
} from "./mvm-mission-contracts";
import { OBJECTIVE_CONTRACTS } from "./objective-contracts";
import {
	MASTERY_SERVER_CONTRACTS,
	SEASON_SERVER_CONTRACTS,
} from "./season-contracts";

/** Filters a plugin contract row holds (RENOWN_MAX_CONTRACT_FILTERS). */
const SEED_FILTERS = 4;

export const MVM_CONTRACT_SEED_PATH =
	"game/tf/addons/sourcemod/configs/renown_mvm_contracts.seed.cfg";
export const CONTRACT_SEED_PATH =
	"game/tf/addons/sourcemod/configs/renown_contracts.seed.cfg";

const MVM_SEED_ROWS: readonly AdminContractDefinition[] = [
	...AOT_ROUTE_CONTRACTS,
	...AOT_POOL_ROUTE_CONTRACTS,
	...MVM_MISSION_CONTRACTS,
	...MVM_MAP_CONTRACTS,
	// Masteries count on every server, with or without the API's list.
	...CLASS_MASTERY_CONTRACTS,
	...CHARGE_MASTERY_CONTRACTS,
	...MASTERY_SERVER_CONTRACTS,
];

const MVM_SEED_IDS = new Set(MVM_SEED_ROWS.map((contract) => contract.id));

const CORE_SEED_ROWS: readonly AdminContractDefinition[] = [
	...CONTRACTS.filter((contract) => !MVM_SEED_IDS.has(contract.id)),
	...OBJECTIVE_CONTRACTS,
	...SEASON_SERVER_CONTRACTS,
];

function quote(value: string): string {
	return `"${value.replaceAll("\\", "\\\\").replaceAll('"', '\\"')}"`;
}

/** A field the plugin needs to count the contract. */
function needed(
	contract: AdminContractDefinition,
	field: "actorField" | "actorType" | "amountField" | "event"
): string {
	const value = contract[field];
	if (value === undefined) {
		throw new Error(`Contract ${contract.id} has no ${field} for the seed`);
	}
	return value;
}

function seedRow(contract: AdminContractDefinition): string[] {
	const id = contract.id ?? "";
	const goal = contract.goal ?? contract.target;
	if (!id || goal === undefined) {
		throw new Error(`A seed contract needs an id and a goal: ${id}`);
	}
	const filters = Object.entries(contract.filters ?? {});
	if (filters.length > SEED_FILTERS) {
		throw new Error(`Contract ${id} has more filters than the plugin holds`);
	}
	const field = (name: string, value: string) =>
		`        ${quote(name)} ${quote(value)}`;
	const lines = [
		`    ${quote(id)}`,
		"    {",
		field("display_name", contract.title ?? contract.displayName ?? id),
		field("cadence", contract.cadence ?? "season"),
		field("mode", contract.mode ?? "any"),
		field("map", contract.mapId ?? contract.map ?? "any"),
		field("mission", contract.mission ?? "any"),
		field("event", needed(contract, "event")),
		field("actor_field", needed(contract, "actorField")),
		field("actor_type", needed(contract, "actorType")),
		field("amount_field", needed(contract, "amountField")),
		field("target", String(goal)),
	];
	if (contract.parent) {
		lines.push(field("parent", contract.parent));
	}
	if (contract.points !== undefined && contract.points !== 1) {
		lines.push(field("points", String(contract.points)));
	}
	const reward = contract.reward ?? contract.rewards;
	lines.push(field("reward_cosmetic", reward ? reward.cosmetic : ""));
	for (const [index, [name, value]] of filters.entries()) {
		lines.push(field(`filter_${index + 1}_field`, name));
		lines.push(field(`filter_${index + 1}_value`, value));
	}
	lines.push("    }");
	return lines;
}

function seedText(
	source: string,
	contracts: readonly AdminContractDefinition[]
): string {
	return [
		`// Generated from ${source}.`,
		"// Keep this file in sync with: bun tools/generate-mvm-contract-seed.ts",
		'"RenownContracts"',
		"{",
		...contracts.flatMap(seedRow),
		"}",
		"",
	].join("\n");
}

/** The two seed files, by repository path, as they must read. */
export function contractSeedFiles(): ReadonlyMap<string, string> {
	return new Map([
		[
			CONTRACT_SEED_PATH,
			seedText(
				"packages/game-data/src/contracts.ts, objective-contracts.ts and season-contracts.ts (season board)",
				CORE_SEED_ROWS
			),
		],
		[
			MVM_CONTRACT_SEED_PATH,
			seedText(
				"packages/game-data/src/mvm-mission-contracts.ts, class-mastery-contracts.ts and season-contracts.ts",
				MVM_SEED_ROWS
			),
		],
	]);
}
