import { describe, expect, test } from "bun:test";

import {
	CONTRACTS_TABS,
	contractsHashOf,
	contractsTabOfHash,
} from "./contracts-place";

// Old links into Contracts still land on the tab that holds what they named.

describe("Contracts tab of an address", () => {
	test("each tab's own hash opens it", () => {
		for (const tab of CONTRACTS_TABS) {
			expect(contractsTabOfHash(contractsHashOf(tab))).toBe(tab);
		}
	});

	test("old section links open the tab that holds them", () => {
		expect(contractsTabOfHash("#daily-orders")).toBe("drawer");
		expect(contractsTabOfHash("#weekly-operations")).toBe("drawer");
		expect(contractsTabOfHash("#community-goal")).toBe("community");
		expect(contractsTabOfHash("#community")).toBe("community");
		expect(contractsTabOfHash("#daily-duty")).toBe("duty");
		expect(contractsTabOfHash("#MISSIONS")).toBe("missions");
	});

	test("no hash or an unknown one opens the ConTracker", () => {
		expect(contractsTabOfHash("")).toBe("contracker");
		expect(contractsTabOfHash("#nothing-here")).toBe("contracker");
	});
});
