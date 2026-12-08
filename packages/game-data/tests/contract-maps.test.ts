// Map names and map ids in the contract and map tables: each stock MvM map
// is named as TF2 names it, and nothing names a map Renown does not serve.

import { describe, expect, test } from "bun:test";
import {
	ALWAYS_TRACKED_CONTRACTS,
	type AdminContractDefinition,
	CONTRACTS,
	findMapById,
	MAPS,
	MVM_MISSIONS,
	STOCK_MVM_MAP_LABELS,
	WORKSHOP_MISSIONS,
} from "../src/index";

/** TF2's own names (resource/tf_english.txt, lines 16463 to 16469). */
const TF_ENGLISH = {
	TF_MVM_Map_Bigrock: "BigRock",
	TF_MVM_Map_CoalTown: "Coal Town",
	TF_MVM_Map_Decoy: "Decoy",
	TF_MVM_Map_Ghost_Town: "Ghost Town",
	TF_MVM_Map_Mannhattan: "Mannhattan",
	TF_MVM_Map_Mannworks: "Mannworks",
	TF_MVM_Map_Rottenburg: "Rottenburg",
};

const TOKEN_BY_MAP: Readonly<Record<string, keyof typeof TF_ENGLISH>> = {
	mvm_bigrock: "TF_MVM_Map_Bigrock",
	mvm_coaltown: "TF_MVM_Map_CoalTown",
	mvm_decoy: "TF_MVM_Map_Decoy",
	mvm_ghost_town: "TF_MVM_Map_Ghost_Town",
	mvm_mannhattan: "TF_MVM_Map_Mannhattan",
	mvm_mannworks: "TF_MVM_Map_Mannworks",
	mvm_rottenburg: "TF_MVM_Map_Rottenburg",
};

const CONTRACT_ROWS: readonly AdminContractDefinition[] = [
	...CONTRACTS,
	...ALWAYS_TRACKED_CONTRACTS,
];

describe("stock MvM map names", () => {
	test("every label equals TF2's string, in the map list too", () => {
		for (const [mapId, label] of Object.entries(STOCK_MVM_MAP_LABELS)) {
			const token = TOKEN_BY_MAP[mapId];
			expect(token && TF_ENGLISH[token]).toBe(label);
			expect(findMapById(mapId)?.label).toBe(label);
		}
		const stock = new Set(MVM_MISSIONS.map((mission) => mission.mapId));
		expect(Object.keys(STOCK_MVM_MAP_LABELS).sort()).toEqual([...stock].sort());
	});

	test("no contract text spells a stock map another way", () => {
		const wrong = CONTRACT_ROWS.flatMap((contract) => {
			const text = `${contract.title ?? ""} ${contract.description ?? ""}`;
			return Object.values(STOCK_MVM_MAP_LABELS).flatMap((label) => {
				const loose = new RegExp(label.replaceAll(" ", " ?"), "gi");
				return [...text.matchAll(loose)]
					.map((match) => match[0])
					.filter((found) => found !== label)
					.map((found) => `${contract.id}: ${found}`);
			});
		});
		expect(wrong).toEqual([]);
	});
});

describe("served maps", () => {
	test("every MvM map in the list has a stock or Workshop mission", () => {
		const played = new Set(
			[...MVM_MISSIONS, ...WORKSHOP_MISSIONS].map((mission) => mission.mapId)
		);
		const empty = MAPS.filter(
			(map) => map.id.startsWith("mvm_") && !played.has(map.id)
		).map((map) => map.id);
		expect(empty).toEqual([]);
	});

	test("every contract is on a map the list or the Workshop catalog has", () => {
		const unknown = CONTRACT_ROWS.filter((contract) => {
			const mapId = contract.mapId ?? contract.map ?? "any";
			return mapId !== "any" && !findMapById(mapId);
		}).map((contract) => contract.id);
		expect(unknown).toEqual([]);
	});
});
