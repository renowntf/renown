import { beforeAll, describe, expect, test } from "bun:test";
import { MVM_MISSIONS } from "@renown/game-data";

import type * as Model from "./contracts-view-model";

// Contracts > Missions, "Find a mission or map": the map as TF2 writes it
// ("mvm_coaltown") and the words in another order found nothing.

let model: typeof Model;

beforeAll(async () => {
	// The web env needs an API address to load.
	process.env.NEXT_PUBLIC_SERVER_URL = "http://localhost:8787";
	model = await import("./contracts-view-model");
}, 30_000);

/** How many missions of Coal Town the board shows for these words. */
function found(query: string): number {
	return MVM_MISSIONS.filter((entry) => entry.mapId === "mvm_coaltown").filter(
		(entry, index) =>
			model.passes(
				{
					done: false,
					entry,
					goal: entry.waves,
					index,
					level: 1,
					mapLabel: "Coal Town",
					progress: 0,
					rotation: false,
				},
				{ ...model.NO_MISSION_FILTERS, query }
			)
	).length;
}

describe("the search of the mission contracts", () => {
	test("finds the map's missions by each way to write the map", () => {
		const all = found("coal town");
		expect(all).toBeGreaterThan(0);
		expect(found("coaltown")).toBe(all);
		expect(found("mvm_coaltown")).toBe(all);
	});

	test("finds one mission by the map first, then its name", () => {
		const mission = MVM_MISSIONS.find(
			(entry) => entry.mapId === "mvm_coaltown"
		);
		expect(found(`coal town ${mission?.name}`)).toBe(1);
		expect(found("coal town no such mission")).toBe(0);
	});
});
