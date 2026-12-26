import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

// The closed bar on a phone keeps one big button beside the ticket. It hides
// the rest of the action, and once hid Join Now and Rejoin with it, so a merc
// who put the "match is ready" notice away saw no way in (renowntf/renown#247).

const read = (path: string) =>
	readFileSync(join(import.meta.dir, path), "utf8");
const COMMENT = /\/\*[\s\S]*?\*\//g;
const RULE = /([^{}]+)\{([^{}]*)\}/g;
const SPACE = /\s+/g;
const CLOSED = '.lb[data-sheet="false"] .pl-sheet.is-compact .pl-go';
const GO_BUTTONS =
	/className="pt-btn pt-btn--go"\s+data-testid="(play|rejoin)-button"/g;

/** The body of the rule with this selector in its list. */
function ruleOf(selector: string): string {
	const rules = [...read("lobby-dock.css").replace(COMMENT, "").matchAll(RULE)];
	const found = rules.find((rule) =>
		(rule[1] ?? "").replace(SPACE, " ").trim().includes(selector)
	);
	return found?.[2] ?? "";
}

describe("the closed phone bar", () => {
	test("Join Now and Rejoin are the panel's green button", () => {
		const source = read("../components/portal/queue-action.tsx");
		expect([...source.matchAll(GO_BUTTONS)].map((hit) => hit[1])).toEqual([
			"play",
			"rejoin",
		]);
	});

	test("the green button stands beside the ticket", () => {
		expect(ruleOf(`${CLOSED} > .pt-stage:has(.pt-btn--go),`)).toContain(
			"display: contents"
		);
		expect(ruleOf(`${CLOSED} .pt-btn--go`)).toContain("grid-column: 2");
	});
});