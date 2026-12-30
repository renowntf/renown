import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";

import { PendingAction } from "./pending-action";

// While the answers are on their way the order sheet has its final size.

const GUEST_RULE = /:root:not\(\[data-merc\]\) \.pl-hold \{\s*display: none;/;

const draw = (open: boolean, recruits: number | null) =>
	renderToStaticMarkup(<PendingAction gate={{ open, recruits }} />);

describe("the action on its way", () => {
	test("the button has its second line from the start", () => {
		expect(draw(true, 82)).toContain("<small");
		expect(draw(false, null)).toContain("<small");
	});

	test("open, or not known yet: the room of the queue's ping line", () => {
		expect(draw(true, 82)).toContain("mm-line pl-hold");
		expect(draw(false, null)).toContain("mm-line pl-hold");
	});

	test("known to be closed: the room of the recruit card", () => {
		const html = draw(false, 82);
		expect(html).not.toContain("mm-line");
		expect(html).toContain("pl-hold");
	});

	test("a guest gets no held room", () => {
		const css = readFileSync(
			join(import.meta.dir, "../../styles/play/order-sheet.css"),
			"utf8"
		);
		expect(css).toMatch(GUEST_RULE);
	});
});
