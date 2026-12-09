import { describe, expect, test } from "bun:test";
import type { PortalSnapshot } from "@renown/game-data";

import { stampsChapter } from "./collector-book-stamps";

// Ghost Town has one mission, and its stamp once read "1 missions on this
// map" and "0 of 1 missions cleared".

const ONE_MISSIONS = /\b1 missions\b/;

const GUEST = { missionContracts: [] } as unknown as PortalSnapshot;

describe("map stamps", () => {
	const items = stampsChapter(GUEST, false).sets.flatMap((set) => set.items);

	test("a map with one mission says 1 mission", () => {
		const ghost = items.find((item) => item.id === "stamp-mvm_ghost_town");
		expect(ghost?.detail).toStartWith("1 mission on this map.");
		expect(ghost?.progressText).toBe("0 of 1 mission cleared");
	});

	test("no stamp counts one mission as missions", () => {
		for (const item of items) {
			expect(`${item.detail} ${item.progressText ?? ""}`).not.toMatch(
				ONE_MISSIONS
			);
		}
	});
});
