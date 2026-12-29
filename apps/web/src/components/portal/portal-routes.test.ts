import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { windowTitle } from "./portal-routes";

const APP = join(import.meta.dir, "../../app");

/** The title a page gives itself: its `const TITLE = "..."`. */
function pageTitle(page: string): string {
	const source = readFileSync(join(APP, page, "page.tsx"), "utf8");
	const title = source.match(/^const TITLE = "([^"]+)";$/m)?.[1];
	if (!title) {
		throw new Error(`${page} has no TITLE`);
	}
	return title;
}

describe("windowTitle", () => {
	test("every tab reads the same after a move as on a fresh load", () => {
		for (const page of [
			"contracts",
			"event",
			"items",
			"live",
			"loadout",
			"mann-co",
			"pass",
			"play",
			"records",
		]) {
			expect(windowTitle(`/${page}`)).toBe(`${pageTitle(page)} | Renown`);
		}
	});

	test("the lobby at the home address is just the name", () => {
		expect(windowTitle("/")).toBe("Renown");
	});

	test("a playlist, a watched match and a board have their page's title", () => {
		expect(windowTitle("/play/expeditions")).toBe(
			"Expeditions, co-op MvM | Renown"
		);
		expect(windowTitle("/live/missions-1")).toBe(
			`${pageTitle("live/[serverId]")} | Renown`
		);
		expect(windowTitle("/records/map")).toBe("Records | Renown");
	});

	test("a slash at the end and an unknown address are safe", () => {
		expect(windowTitle("/items/")).toBe("Items | Renown");
		expect(windowTitle("/nowhere")).toBe("Renown");
	});
});
