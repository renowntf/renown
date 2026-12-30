import { describe, expect, test } from "bun:test";

import {
	EARLY_MARK,
	type EarlyTarget,
	type EarlyWindow,
	earlyTapScript,
} from "./early-tap";

// The script as the page runs it: its text, run against a window stood in for.

/** A thing on the page. What reaches its own code goes to `heard`. */
function thing(isButton: boolean) {
	const heard: string[] = [];
	const marks = new Set<string>();
	const self: EarlyTarget = {
		closest: () => (isButton ? self : null),
		dispatchEvent: (event) => heard.push(event.type) > 0,
		isConnected: true,
		removeAttribute: (name) => {
			marks.delete(name);
		},
		setAttribute: (name) => {
			marks.add(name);
		},
	};
	return { heard, marks, self };
}

function loadPage() {
	const listeners = new Map<string, (event: Event) => void>();
	const win: EarlyWindow = {
		addEventListener: (type, listener) => {
			listeners.set(type, listener);
		},
		removeEventListener: (type) => {
			listeners.delete(type);
		},
	};
	new Function("window", earlyTapScript())(win);
	return {
		listeners,
		/** One event on `on`; true when it went on to the site's code. */
		send: (type: string, on: EarlyTarget): boolean => {
			let through = true;
			const event = new Event(type);
			Object.defineProperty(event, "target", { value: on });
			event.stopPropagation = () => {
				through = false;
			};
			listeners.get(type)?.(event);
			return through;
		},
		wake: () => win.renownAwake?.(),
	};
}

const TAP = [
	"pointerdown",
	"touchstart",
	"pointerup",
	"touchend",
	"mousedown",
	"mouseup",
	"click",
];

describe("a press before the page is awake", () => {
	test("lights the button, and reaches it once when the page wakes", () => {
		const page = loadPage();
		const button = thing(true);
		expect(TAP.map((type) => page.send(type, button.self))).not.toContain(true);
		expect([...button.marks]).toEqual([EARLY_MARK]);
		expect(button.heard).toEqual([]);
		page.wake();
		expect(button.heard).toEqual([
			"pointerdown",
			"pointerup",
			"mousedown",
			"mouseup",
			"click",
		]);
		expect(button.marks.size).toBe(0);
		expect(page.listeners.size).toBe(0);
		page.wake();
		expect(button.heard).toHaveLength(5);
	});

	test("only the button pressed last hears it, once", () => {
		const page = loadPage();
		const [first, last] = [thing(true), thing(true)];
		for (const on of [first, last, last]) {
			for (const type of TAP) {
				page.send(type, on.self);
			}
		}
		expect(first.marks.size).toBe(0);
		page.wake();
		expect(first.heard).toEqual([]);
		expect(last.heard.filter((type) => type === "click")).toHaveLength(1);
	});

	test("a finger that scrolls away from a button presses nothing", () => {
		const page = loadPage();
		const button = thing(true);
		page.send("pointerdown", button.self);
		page.send("touchstart", button.self);
		page.send("pointercancel", button.self);
		page.wake();
		expect(button.heard).toEqual([]);
	});

	test("a button that left the page is not pressed", () => {
		const page = loadPage();
		const button = thing(true);
		page.send("click", button.self);
		button.self.isConnected = false;
		page.wake();
		expect(button.heard).toEqual([]);
	});

	test("a form's button sends once: the early click itself does nothing", () => {
		const page = loadPage();
		const early = new Event("click", { cancelable: true });
		const button = thing(true);
		Object.defineProperty(early, "target", { value: button.self });
		page.listeners.get("click")?.(early);
		expect(early.defaultPrevented).toBe(true);
		page.wake();
		expect(button.heard).toEqual(["click"]);
	});

	test("a click on a link goes through, and is not repeated", () => {
		const page = loadPage();
		const link = thing(false);
		expect(page.send("pointerdown", link.self)).toBe(false);
		expect(page.send("click", link.self)).toBe(true);
		page.wake();
		expect(link.heard).toEqual([]);
	});
});
