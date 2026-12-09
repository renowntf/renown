import { describe, expect, test } from "bun:test";

import { modalOpened } from "./toast-layer-rules";

// A stand-in for a changed element: only what the rule reads.
const node = (nodeName: string, open: boolean, modal: boolean) => ({
	matches: (selector: string) => selector === ":modal" && modal,
	nodeName,
	open,
});

describe("toast layer", () => {
	test("goes back on top when a modal dialog opens", () => {
		expect(modalOpened([node("DIALOG", true, true)])).toBe(true);
		expect(
			modalOpened([node("DETAILS", true, false), node("DIALOG", true, true)])
		).toBe(true);
	});

	test("stays put for a closed dialog, a non-modal one and other nodes", () => {
		expect(modalOpened([node("DIALOG", false, false)])).toBe(false);
		expect(modalOpened([node("DIALOG", true, false)])).toBe(false);
		expect(modalOpened([node("DETAILS", true, false)])).toBe(false);
		expect(modalOpened([null, {}])).toBe(false);
		expect(modalOpened([])).toBe(false);
	});
});
