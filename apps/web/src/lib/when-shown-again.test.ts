import { expect, test } from "bun:test";

import { whenBackOnTab, whenShownAgain } from "./when-shown-again";

const pageShow = (persisted: boolean) =>
	Object.assign(new Event("pageshow"), { persisted });

test("runs for a page that Back brought back, not for a new one", () => {
	const page = new EventTarget();
	let runs = 0;
	const stop = whenShownAgain(() => {
		runs += 1;
	}, page);

	page.dispatchEvent(pageShow(false));
	expect(runs).toBe(0);
	page.dispatchEvent(pageShow(true));
	expect(runs).toBe(1);

	stop();
	page.dispatchEvent(pageShow(true));
	expect(runs).toBe(1);
});

test("runs when the tab comes back to the front, not when it leaves", () => {
	const page = Object.assign(new EventTarget(), { visibilityState: "hidden" });
	let runs = 0;
	const stop = whenBackOnTab(() => {
		runs += 1;
	}, page);

	page.dispatchEvent(new Event("visibilitychange"));
	expect(runs).toBe(0);
	page.visibilityState = "visible";
	page.dispatchEvent(new Event("visibilitychange"));
	expect(runs).toBe(1);

	stop();
	page.dispatchEvent(new Event("visibilitychange"));
	expect(runs).toBe(1);
});
