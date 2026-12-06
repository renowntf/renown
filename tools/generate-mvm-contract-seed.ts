import { writeFileSync } from "node:fs";
import {
	AOT_ROUTE_CONTRACTS,
	MVM_MAP_CONTRACTS,
	MVM_MISSION_CONTRACTS,
} from "../packages/game-data/src/index";

const outputPath =
	"game/tf/addons/sourcemod/configs/renown_mvm_contracts.seed.cfg";
const contracts = [
	...AOT_ROUTE_CONTRACTS,
	...MVM_MISSION_CONTRACTS,
	...MVM_MAP_CONTRACTS,
];

function quote(value: string): string {
	return '"' + value.replaceAll("\\", "\\\\").replaceAll('"', '\\"') + '"';
}

type SeedField =
	| "actorField"
	| "actorType"
	| "amountField"
	| "event"
	| "mission";

/** A field the plugin needs to count the contract; the AOT kind may lack it. */
function needed(
	contract: (typeof contracts)[number],
	field: SeedField
): string {
	const value = contract[field];
	if (value === undefined) {
		throw new Error(`Contract ${contract.id} has no ${field} for the seed`);
	}
	return value;
}

const lines = [
	"// Generated from packages/game-data/src/mvm-missions.ts.",
	"// Keep this file in sync with: bun tools/generate-mvm-contract-seed.ts",
	'"RenownContracts"',
	"{",
];

for (const contract of contracts) {
	lines.push("    " + quote(contract.id), "    {");
	lines.push('        "display_name" ' + quote(contract.title));
	lines.push('        "cadence" ' + quote(contract.cadence));
	lines.push('        "mode" ' + quote(contract.mode));
	lines.push('        "map" ' + quote(contract.mapId));
	lines.push('        "mission" ' + quote(needed(contract, "mission")));
	lines.push('        "event" ' + quote(needed(contract, "event")));
	lines.push('        "actor_field" ' + quote(needed(contract, "actorField")));
	lines.push('        "actor_type" ' + quote(needed(contract, "actorType")));
	lines.push(
		'        "amount_field" ' + quote(needed(contract, "amountField"))
	);
	lines.push('        "target" ' + quote(String(contract.goal)));
	// Only bonus objectives and contracts worth more than 1 per event.
	const parent = ("parent" in contract && contract.parent) || "";
	const points = ("points" in contract && contract.points) || 1;
	if (parent !== "") {
		lines.push(`        "parent" ${quote(parent)}`);
	}
	if (points !== 1) {
		lines.push(`        "points" ${quote(String(points))}`);
	}
	lines.push('        "reward_cosmetic" ' + quote(contract.reward.cosmetic));
	for (const [index, [field, value]] of Object.entries(
		contract.filters ?? {}
	).entries()) {
		if (index >= 4) {
			break;
		}
		lines.push('        "filter_' + (index + 1) + '_field" ' + quote(field));
		lines.push('        "filter_' + (index + 1) + '_value" ' + quote(value));
	}
	lines.push("    }");
}

lines.push("}", "");
writeFileSync(outputPath, lines.join("\n"), "utf8");
console.log(
	"Generated " + contracts.length + " MvM/map contracts at " + outputPath
);
