import { describe, expect, test } from "bun:test";

import { isRecordsPath, RECORDS_GATE_PATH } from "./records-gate";

describe("the Stats and Records gate", () => {
	test("covers the boards and everything under them, nothing else", () => {
		for (const path of [
			"/stats",
			"/stats/opengraph-image",
			"/records",
			"/records/map",
			"/records/map/mvm_mannworks",
			"/records/player/76561198000000000",
			"/records/run/r1/opengraph-image",
		]) {
			expect(isRecordsPath(path)).toBe(true);
		}
		for (const path of [
			"/",
			"/statsx",
			"/recordsbook",
			"/play",
			"/contracts",
			"/docs/stats",
			RECORDS_GATE_PATH,
		]) {
			expect(isRecordsPath(path)).toBe(false);
		}
	});
});
