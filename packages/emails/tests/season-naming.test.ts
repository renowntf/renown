import { describe, expect, test } from "bun:test";

import { LAUNCH_UPDATE } from "../../game-data/src/launch-update";
import { DEFAULT_SEASON } from "../../game-data/src/season-config";
import {
	DEFAULT_XP_WAYS,
	EMAIL_EXAMPLES,
	EXAMPLE_CONTEXT,
	enlisted,
	serversOpen,
} from "../src/index";

// The naming rule of 8 Dec 2026: the season is named from the season config,
// the update page is the launch update's (The Foundry), and no email writes
// a season number of its own.

const SEASON_NUMBER = /season\s+\d/gi;

/** Every "Season <number>" in a mail, with the season's own label taken out. */
function strayNumbers(text: string): string[] {
	return [
		...text.replaceAll(DEFAULT_SEASON.label, "").matchAll(SEASON_NUMBER),
	].map((found) => found[0]);
}

describe("enlisted and servers open name the season from its config", () => {
	test("the examples carry the season config's label", () => {
		expect(EMAIL_EXAMPLES.enlisted.seasonName).toBe(DEFAULT_SEASON.label);
		expect(EMAIL_EXAMPLES["servers-open"].seasonName).toBe(
			DEFAULT_SEASON.label
		);
	});

	test("enlisted: the season config's name, and no other season number", () => {
		const mail = enlisted(EMAIL_EXAMPLES.enlisted, EXAMPLE_CONTEXT);
		expect(mail.text).toContain(`${DEFAULT_SEASON.label} enlistment`);
		expect(mail.text).toContain(`your ${DEFAULT_SEASON.label} level`);
		for (const part of [mail.subject, mail.preheader, mail.html, mail.text]) {
			expect(strayNumbers(part)).toEqual([]);
		}
	});

	test("servers open: the season config's name, and no other season number", () => {
		const mail = serversOpen(EMAIL_EXAMPLES["servers-open"], EXAMPLE_CONTEXT);
		expect(mail.subject).toBe(
			`The servers are open: ${DEFAULT_SEASON.label} is live`
		);
		for (const part of [mail.subject, mail.preheader, mail.html, mail.text]) {
			expect(strayNumbers(part)).toEqual([]);
		}
	});

	test("the way to the update page names The Foundry", () => {
		const way = DEFAULT_XP_WAYS.find((entry) => entry.path === "/season-0");
		expect(way?.title).toBe(`Read ${LAUNCH_UPDATE.shortName} update page`);
		expect(way?.path).toBe(LAUNCH_UPDATE.href);
	});
});
