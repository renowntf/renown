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

	test("targets only go up, so no rank is ever taken back (#216)", () => {
		// The targets from before play data set them.
		const before: Record<string, number[]> = {
			demoman: [100, 300, 15, 5, 10],
			engineer: [30, 300, 15, 5, 10],
			heavy: [100, 400, 25, 10, 10],
			medic: [50_000, 15, 15, 250_000, 10],
			pyro: [100, 300, 15, 10, 10],
			scout: [100, 25_000, 15, 10, 10],
			sniper: [100, 50, 15, 10, 10],
			soldier: [100, 300, 15, 5, 10],
			spy: [100, 50, 10, 20, 10],
		};
		for (const { id, steps } of CLASS_MASTERY) {
			for (const [index, step] of steps.entries()) {
				const old = before[id]?.[index];
				expect(old).toBeDefined();
				expect(step.goal).toBeGreaterThanOrEqual(old ?? 0);
			}
			expect(steps[4]?.goal).toBe(15);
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
