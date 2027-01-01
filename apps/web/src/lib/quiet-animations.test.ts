import { describe, expect, test } from "bun:test";
import { join } from "node:path";
import { file, Glob } from "bun";

import { quietAnimationsScript, ROUND_EVENT } from "./quiet-animations";

/** The script as the page runs it, on targets of this test's own. */
function pageTarget(): EventTarget {
	class PageTarget extends EventTarget {}
	new Function("EventTarget", quietAnimationsScript())(PageTarget);
	return new PageTarget();
}

describe("quietAnimationsScript", () => {
	test("leaves out the listener for an animation's rounds, and only that", () => {
		const target = pageTarget();
		const heard: string[] = [];
		for (const type of [ROUND_EVENT, "animationend", "click"]) {
			target.addEventListener(type, (event) => heard.push(event.type));
			target.dispatchEvent(new Event(type));
		}
		expect(heard).toEqual(["animationend", "click"]);
	});

	test("a listener keeps its options", () => {
		const target = pageTarget();
		let heard = 0;
		target.addEventListener("click", () => heard++, { once: true });
		target.dispatchEvent(new Event("click"));
		target.dispatchEvent(new Event("click"));
		expect(heard).toBe(1);
	});

	test("no code of the site waits for an event that never comes", async () => {
		const src = join(import.meta.dir, "..");
		const waiting: string[] = [];
		for await (const path of new Glob("**/*.{ts,tsx}").scan(src)) {
			const code = await file(join(src, path)).text();
			if (
				!path.includes("quiet-animations") &&
				/animationiteration/i.test(code)
			) {
				waiting.push(path);
			}
		}
		expect(waiting).toEqual([]);
	});
});
