import { describe, expect, test } from "bun:test";

import {
	CLASS_MASTERY,
	MASTERY_RANKS,
	masteryContractId,
	masteryTitle,
} from "../src/index";

describe("class mastery", () => {
	test("nine classes, five ranks each, every step filtered to its class", () => {
		expect(CLASS_MASTERY).toHaveLength(9);
		expect(MASTERY_RANKS).toHaveLength(5);
		for (const definition of CLASS_MASTERY) {
			expect(definition.steps).toHaveLength(5);
			for (const step of definition.steps) {
				expect(step.filters.player_class).toBe(definition.id);
				expect(step.goal).toBeGreaterThan(0);
				expect(step.task).not.toContain("\u2014");
			}
		}
	});

	test("Rank V is the Master title", () => {
		const pyro = CLASS_MASTERY.find((entry) => entry.id === "pyro");
		if (!pyro) throw new Error("missing");
		expect(masteryTitle(pyro, 5)).toBe("Pyro Master");
		expect(masteryTitle(pyro, 0)).toBeNull();
		expect(masteryContractId("pyro", 5)).toBe("class-mastery-pyro-5");
	});
});
