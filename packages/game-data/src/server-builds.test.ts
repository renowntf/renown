import { describe, expect, test } from "bun:test";

import { buildDayVersion, buildMatch, touchesGameBuild } from "./server-builds";

const OLD = "1111111111111111111111111111111111111111";
const MASTER = "2222222222222222222222222222222222222222";

describe("server builds against master", () => {
	test("master's own commit matches without asking GitHub", () => {
		expect(buildMatch(MASTER, MASTER, null)).toBe("master");
	});

	test("an older build matches when no game file changed since", () => {
		const web = ["apps/web/src/app/page.tsx", "tools/check-file-lines.ts"];
		expect(buildMatch(OLD, MASTER, { files: web, status: "ahead" })).toBe(
			"same-game"
		);
	});

	test("an older build is behind when master changed the game", () => {
		for (const file of [
			"game/tf/addons/sourcemod/scripting/renown.sp",
			"packages/game-data/src/missions.ts",
			"tools/aot.lock.json",
		]) {
			expect(buildMatch(OLD, MASTER, { files: [file], status: "ahead" })).toBe(
				"behind"
			);
		}
	});

	test("a build master does not contain, or no answer from GitHub", () => {
		expect(buildMatch(OLD, MASTER, { files: [], status: "diverged" })).toBe(
			"off-master"
		);
		expect(buildMatch(OLD, MASTER, { files: [], status: "behind" })).toBe(
			"off-master"
		);
		expect(buildMatch(OLD, MASTER, null)).toBe("unknown");
		expect(buildMatch(OLD, null, null)).toBe("unknown");
		expect(buildMatch(OLD, MASTER, { files: null, status: "ahead" })).toBe(
			"unknown"
		);
	});

	test("only the package's own paths count", () => {
		expect(touchesGameBuild(["tools/aot-source.ts"])).toBe(true);
		expect(touchesGameBuild(["tools/aot-source.test.ts"])).toBe(false);
		expect(touchesGameBuild(["gamedata.md", "apps/game/x.ts"])).toBe(false);
	});

	test("the version is the commit's day in UTC", () => {
		expect(buildDayVersion(new Date("2026-12-12T23:30:00Z"))).toBe(
			"2026.12.12"
		);
	});
});
