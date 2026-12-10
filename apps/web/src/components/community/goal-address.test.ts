import { describe, expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { COMMUNITY_REDIRECTS } from "../../lib/old-addresses";
import { asksForGoal, GOAL_HASH, GOAL_HREF } from "./goal-address";

const WEB = join(import.meta.dir, "..", "..", "..");

describe("the community goal's address", () => {
	test("is the Contracts tab with the fight's hash", () => {
		expect(GOAL_HREF).toBe("/contracts#community-goal");
		expect(existsSync(join(WEB, "src", "app", "contracts"))).toBe(true);
	});

	test("asksForGoal reads an address or a bare hash", () => {
		expect(asksForGoal(GOAL_HREF)).toBe(true);
		expect(asksForGoal(GOAL_HASH)).toBe(true);
		expect(asksForGoal("https://renown.tf/contracts#community-goal")).toBe(
			true
		);
		expect(asksForGoal("/contracts")).toBe(false);
		expect(asksForGoal("")).toBe(false);
	});

	test("the old /community page is gone and its address lands on the fight", () => {
		expect(existsSync(join(WEB, "src", "app", "community", "page.tsx"))).toBe(
			false
		);
		expect(COMMUNITY_REDIRECTS).toEqual([
			{ destination: GOAL_HREF, permanent: false, source: "/community" },
		]);
		const config = readFileSync(join(WEB, "next.config.ts"), "utf8");
		expect(config).toContain("...COMMUNITY_REDIRECTS");
	});

	test("the sitemap no longer lists /community", () => {
		const sitemap = readFileSync(join(WEB, "src", "app", "sitemap.ts"), "utf8");
		expect(sitemap).not.toContain('"/community"');
	});
});
