import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

// The timer line (the fuse) on a notice card burns inside the plate, clear
// of its edge and its round corners (renowntf/renown#182): never a strip
// glued along the card's foot.

const read = (path: string) =>
	readFileSync(join(import.meta.dir, path), "utf8");
const COMMENT = /\/\*[\s\S]*?\*\//g;
const RULE = /([^{}]+)\{([^{}]*)\}/g;
const ABSOLUTE = /position:\s*absolute/;
const ROUND = /border-radius:\s*[1-9]/;
const SIDES = ["bottom", "left", "right"] as const;
const CLEAR_PX = 4;
const FUSE = /fuse\b/;
const LABEL = / i$/;

/** The sheets of the notice cards: the stack, the toasts, the party's. */
const NOTICE_SHEETS = [
	"notifications.css",
	"notifications-list.css",
	"post-match-card.css",
	"base/notices.css",
	"toast-layer.css",
	...readdirSync(join(import.meta.dir, "party"))
		.filter((name) => name.endsWith(".css"))
		.map((name) => `party/${name}`),
];

/** Every fuse a notice sheet places, with its rule. */
function fuses(): { body: string; selector: string }[] {
	return NOTICE_SHEETS.flatMap((file) =>
		[...read(file).replace(COMMENT, "").matchAll(RULE)]
			.map((rule) => ({
				body: rule[2] ?? "",
				selector: (rule[1] ?? "").trim(),
			}))
			.filter(
				(rule) =>
					FUSE.test(rule.selector) &&
					!rule.selector.includes("::") &&
					!LABEL.test(rule.selector) &&
					ABSOLUTE.test(rule.body)
			)
	);
}

/** A side's offset in px, or null when the rule does not set it. */
function inset(body: string, side: (typeof SIDES)[number]): number | null {
	const value = body.match(new RegExp(`(?:^|[;\\s])${side}:\\s*(-?[\\d.]+)px`));
	return value ? Number(value[1]) : null;
}

describe("the timer line on a notice", () => {
	test("the stack card and the next-match dial are the fuses there are", () => {
		expect(fuses().map((rule) => rule.selector)).toEqual([
			".nt-card__fuse",
			".pmq-dial .pmq-fuse",
		]);
	});

	test("every fuse stands clear of the bottom and both sides", () => {
		const flush = fuses().flatMap((rule) =>
			SIDES.filter((side) => (inset(rule.body, side) ?? 0) < CLEAR_PX).map(
				(side) => `${rule.selector} ${side}`
			)
		);
		expect(flush).toEqual([]);
	});

	test("every fuse keeps its time where other motion is off", () => {
		for (const [sheet, fuse, time] of [
			["notifications.css", ".nt-card__fuse", "--nt-fuse"],
			["post-match.css", ".pmq-fuse", "--pmq-fuse"],
		] as const) {
			const kept = [...read(sheet).replace(COMMENT, "").matchAll(RULE)]
				.filter(
					(rule) =>
						rule[1]?.trim().endsWith(`${fuse}::before`) &&
						rule[2]?.includes(`animation-duration: var(${time}, `) &&
						rule[2].includes("!important")
				)
				.map((rule) => (rule[1] ?? "").trim());
			expect(kept).toHaveLength(2);
			expect(kept).toContain(`html[data-low-perf] ${fuse}::before`);
		}
	});

	test("the card fuse has round ends", () => {
		const card = fuses().find((rule) => rule.selector === ".nt-card__fuse");
		expect(card?.body ?? "").toMatch(ROUND);
	});
});
