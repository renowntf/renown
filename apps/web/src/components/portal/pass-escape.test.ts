import { describe, expect, test } from "bun:test";

import { menuKey } from "../shell/use-menu-keys";
import { closePassOnEscape } from "./pass-escape";

/** A key event that records whether it was marked as used. */
function key(name: string) {
	const event = {
		defaultPrevented: false,
		key: name,
		preventDefault: () => {
			event.defaultPrevented = true;
		},
	};
	return event;
}

describe("Escape on an open pass", () => {
	test("closes the pass and marks the key, so the menu keys skip it", () => {
		const event = key("Escape");
		let closed = 0;
		expect(
			closePassOnEscape(event, () => {
				closed += 1;
			})
		).toBe(true);
		expect(closed).toBe(1);
		expect(event.defaultPrevented).toBe(true);
		// The menu keys would open the system menu for this key on the lobby;
		// they return early on a key that is already used (defaultPrevented).
		expect(menuKey("Escape", { lobby: true, tab: "portal" })).toEqual({
			kind: "menu",
		});
	});

	test("any other key leaves the pass open and the key unmarked", () => {
		const event = key("g");
		let closed = 0;
		expect(
			closePassOnEscape(event, () => {
				closed += 1;
			})
		).toBe(false);
		expect(closed).toBe(0);
		expect(event.defaultPrevented).toBe(false);
	});
});
