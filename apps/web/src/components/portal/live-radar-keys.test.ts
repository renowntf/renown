import { describe, expect, test } from "bun:test";

import { takesEscape } from "./live-radar-keys";

// Escape closes the radar's card or the big map, and only that: the site's
// own Escape, which goes back to the lobby, leaves a used key press alone.

function press(key: string, used = false) {
	return new (class {
		defaultPrevented = used;
		key = key;
		preventDefault() {
			this.defaultPrevented = true;
		}
	})();
}

describe("Escape on the radar", () => {
	test("is used up, so the page behind does not go back too", () => {
		const event = press("Escape");
		expect(takesEscape(event, false)).toBe(true);
		expect(event.defaultPrevented).toBe(true);
	});

	test("belongs to a dialog that is open over the page", () => {
		const event = press("Escape");
		expect(takesEscape(event, true)).toBe(false);
		expect(event.defaultPrevented).toBe(false);
	});

	test("another key, or one that is used already, does nothing here", () => {
		const other = press("e");
		expect(takesEscape(other, false)).toBe(false);
		expect(other.defaultPrevented).toBe(false);
		expect(takesEscape(press("Escape", true), false)).toBe(false);
	});
});
