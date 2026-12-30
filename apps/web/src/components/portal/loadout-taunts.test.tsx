import { beforeAll, describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";

import type {
	barClosedLine as barClosedLineType,
	LoadoutTaunts as LoadoutTauntsType,
} from "./loadout-taunts";

// The Taunts shelf before the merc's taunts are in: a change then would be
// made on a bar that is not theirs, so the slots wait and the shelf says why.

let barClosedLine: typeof barClosedLineType;
let LoadoutTaunts: typeof LoadoutTauntsType;

beforeAll(async () => {
	// The web env needs an API address to load.
	process.env.NEXT_PUBLIC_SERVER_URL = "http://localhost:8787";
	({ barClosedLine, LoadoutTaunts } = await import("./loadout-taunts"));
}, 30_000);

const SLOT_BUTTON = /<button aria-label="Slot \d[^>]*>/g;

/** The shelf as first drawn: how many slot buttons can be pressed. */
function drawn(authenticated: boolean) {
	const html = renderToStaticMarkup(
		<LoadoutTaunts authenticated={authenticated} />
	);
	const slots = html.match(SLOT_BUTTON) ?? [];
	return {
		html,
		open: slots.filter((slot) => !slot.includes('disabled=""')).length,
		slots: slots.length,
	};
}

describe("the slots of the Taunts shelf", () => {
	test("signed out they are off, and the shelf asks to sign in", () => {
		const { html, open, slots } = drawn(false);
		expect(slots).toBe(8);
		expect(open).toBe(0);
		expect(html).toContain("Sign in with Steam to change your bar.");
	});

	test("they are off while the merc's taunts are on their way", () => {
		const { html, open, slots } = drawn(true);
		expect(slots).toBe(8);
		expect(open).toBe(0);
		expect(html).toContain("Loading your taunts...");
	});

	test("a failed answer says so, and only a good one opens them", () => {
		expect(barClosedLine(true, "error")).toContain("did not load");
		expect(barClosedLine(true, "missing")).toContain("did not load");
		expect(barClosedLine(true, "ready")).toBeNull();
	});
});
