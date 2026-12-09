import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import {
	BOUNTY_POINTS,
	bountiesOfMission,
	MVM_MISSIONS,
	MVM_ROBOT_BOUNTIES,
} from "../src";

// The manual's Contracts page states how many robot bounties a mission has
// and what each is worth. It once said "one 100 CP bounty per named robot"
// while a mission has at most a headliner and a regular.

const WORDS = ["no", "one", "two", "three", "four"];

const page = readFileSync(
	join(
		import.meta.dir,
		"..",
		"..",
		"..",
		"apps/fumadocs/content/docs/contracts.mdx"
	),
	"utf8"
);

describe("the manual's mission bounties", () => {
	test("states how many bounties a mission has, from the data", () => {
		const counts = MVM_MISSIONS.map(
			(mission) => bountiesOfMission(mission.id).length
		);
		const fewest = Math.min(...counts);
		const most = Math.max(...counts);
		const said =
			fewest === most
				? `${WORDS[most]} robot bount`
				: `${WORDS[fewest]} or ${WORDS[most]} robot bounties`;
		expect(fewest).toBeGreaterThan(0);
		expect(page).toContain(`Every stock mission has ${said}`);
		expect(page).not.toContain("bounty per named robot");
	});

	test("states the CP every bounty is worth, and its tiers", () => {
		for (const bounty of MVM_ROBOT_BOUNTIES) {
			expect(bounty.goal).toBe(BOUNTY_POINTS);
		}
		expect(page).toContain(`bounties of ${BOUNTY_POINTS} CP each`);
		const tiers = new Set(MVM_ROBOT_BOUNTIES.map((bounty) => bounty.tier));
		expect([...tiers].sort()).toEqual(["headliner", "regular"]);
		expect(page).toContain("its headliner");
		expect(page).toContain("its regular");
	});
});
