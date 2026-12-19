import { describe, expect, test } from "bun:test";
import { MVM_MISSIONS } from "@renown/game-data";

import { missionOf } from "./routes/live";

// A live or just-played match names its mission only when it runs one: an
// Expedition (Raid, Escort and Gauntlet too) runs a map, so the map names it
// once on the card (#110).
const [mission] = MVM_MISSIONS;
if (!mission) {
	throw new Error("no MvM mission in game-data");
}

describe("missionOf", () => {
	test("a mission keeps its own name", () => {
		expect(missionOf(mission.id, "rift").name).toBe(mission.name);
	});

	test("an Expedition has no mission name, and keeps its difficulty", () => {
		const shown = missionOf(mission.id, "expedition");
		expect(shown.name).toBe("");
		expect(shown.difficulty).toBe(mission.difficulty);
	});
});
