import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { placeDrawer } from "@renown/ui/hooks/use-back";
import { drawerStack, drawersIn } from "@renown/ui/lib/drawer-stack";

/** One tab as a browser runs it: a step back lands a moment later, after
 * what the page does in the meantime. `run` lets that moment pass. On a slow
 * phone the moment is seconds long (`lands`). */
function tab(address = "/", lands = 10) {
	const entries: { href: string; state: unknown }[] = [
		{ href: address, state: { __NA: true, rnKey: "page" } },
	];
	let at = 0;
	/** The tab's clock, in milliseconds; `run` moves it on. */
	let clock = 0;
	let waiting: { due: number; what: () => void }[] = [];
	const after = (ms: number, what: () => void) => {
		waiting.push({ due: clock + ms, what });
	};
	/** What each step said of itself: true for the stack's own. */
	const own: boolean[] = [];
	const here = () => entries[at] as { href: string; state: unknown };
	const land = (to: number) => {
		at = Math.max(0, to);
		own.push(stack.moved(here().state));
	};
	/** Runs as soon as the stack has asked for a step back. */
	let asked = () => {
		// Most tests have nothing to do then.
	};
	const history = {
		back() {
			after(lands, () => land(at - 1));
			asked();
		},
		pushState(state: unknown, _title: string, url?: string | URL | null) {
			const href = url ? String(url) : here().href;
			entries.splice(at + 1);
			entries.push({ href, state });
			at = entries.length - 1;
		},
		replaceState(state: unknown, _title: string, url?: string | URL | null) {
			entries[at] = { href: url ? String(url) : here().href, state };
		},
		get state() {
			return here().state;
		},
	};
	const stack = drawerStack({
		history,
		href: () => here().href,
		later: (what, ms) => after(ms, what),
		now: () => clock,
	});
	return {
		/** Something the page does `ms` from now. */
		after,
		at: () => at,
		/** The visitor presses Back. */
		back: () => land(at - 1),
		drawers: () => drawersIn(here().state).length,
		history,
		href: () => here().href,
		land,
		onAsked(what: () => void) {
			asked = what;
		},
		own,
		run() {
			while (waiting.length > 0) {
				const next = waiting.reduce((a, b) => (b.due < a.due ? b : a));
				waiting = waiting.filter((job) => job !== next);
				clock = Math.max(clock, next.due);
				next.what();
			}
		},
		size: () => entries.length,
		stack,
	};
}

/** A drawer that shuts when Back asks it to, as the site's do. */
function drawer(page: ReturnType<typeof tab>) {
	const self = {
		close() {
			self.open = false;
			self.gone();
		},
		gone: () => {
			// Set below, once it is open.
		},
		open: true,
	};
	self.gone = page.stack.open(() => self.close());
	return self;
}

describe("Back closes a phone drawer", () => {
	test("the drawer has an entry of its own, and Back shuts it", () => {
		const page = tab();
		const sheet = drawer(page);
		expect(page.drawers()).toBe(1);
		page.back();
		page.run();
		expect(sheet.open).toBe(false);
		expect(page.at()).toBe(0);
		// The router hears of the visitor's own Back.
		expect(page.own).toEqual([false]);
	});

	test("a drawer over a drawer: Back closes the top one only", () => {
		const page = tab();
		const picker = drawer(page);
		const modifiers = drawer(page);
		page.back();
		page.run();
		expect([picker.open, modifiers.open]).toEqual([true, false]);
		page.back();
		expect(picker.open).toBe(false);
	});

	test("closed by its own button, its entry goes and the page is not told", () => {
		const page = tab();
		drawer(page).close();
		page.run();
		expect(page.at()).toBe(0);
		expect(page.own).toEqual([true]);
	});
});

describe("a drawer that waits for an answer", () => {
	test("Back leaves it open, and closes it once the answer came", () => {
		const page = tab();
		let held = true;
		let open = true;
		const gone = placeDrawer(
			page.stack,
			() => {
				open = false;
			},
			() => held
		);
		page.back();
		page.run();
		expect([open, page.at(), page.drawers()]).toEqual([true, 1, 1]);
		held = false;
		page.back();
		gone();
		page.run();
		expect([open, page.at(), page.drawers()]).toEqual([false, 0, 0]);
	});

	test("closed by the page after such a Back, its entry goes too", () => {
		const page = tab();
		const gone = placeDrawer(
			page.stack,
			() => {
				// The page closes it itself.
			},
			() => true
		);
		page.back();
		gone();
		page.run();
		expect([page.at(), page.drawers()]).toEqual([0, 0]);
	});
});

describe("a drawer that opens the next one (#175)", () => {
	test("the mission list stays open when the details drawer closes", () => {
		const page = tab();
		const details = drawer(page);
		details.close();
		const picker = drawer(page);
		page.run();
		expect(picker.open).toBe(true);
		expect([page.at(), page.size(), page.drawers()]).toEqual([1, 2, 1]);
		page.back();
		page.run();
		expect(picker.open).toBe(false);
		expect(page.at()).toBe(0);
	});

	test("also when it opens while the step back is on its way", () => {
		const page = tab();
		drawer(page).close();
		const late: ReturnType<typeof drawer>[] = [];
		page.onAsked(() => late.push(drawer(page)));
		page.run();
		expect(late.map((one) => one.open)).toEqual([true]);
		expect([page.at(), page.drawers()]).toEqual([1, 1]);
	});

	test("also when it opens before the first one closes", () => {
		const page = tab();
		const menu = drawer(page);
		const form = drawer(page);
		menu.close();
		page.run();
		expect(form.open).toBe(true);
		page.back();
		page.run();
		expect(form.open).toBe(false);
		// The menu's entry under it went too: the next Back leaves the page.
		expect(page.at()).toBe(0);
	});

	test("two drawers that close together leave nothing behind", () => {
		const page = tab();
		const picker = drawer(page);
		const modifiers = drawer(page);
		picker.close();
		modifiers.close();
		page.run();
		expect([page.at(), page.drawers()]).toEqual([0, 0]);
	});
});

describe("Back to a page that a drawer's link left", () => {
	/** Opens a menu and follows a link in it to another page. */
	function follow(page: ReturnType<typeof tab>, href: string) {
		const menu = drawer(page);
		page.stack.leave();
		menu.close();
		page.after(300, () =>
			page.history.pushState({ __NA: true, rnKey: href }, "", href)
		);
		page.run();
	}

	test("one press is enough, and the router hears of that one only", () => {
		const page = tab();
		follow(page, "/items");
		page.back();
		page.run();
		expect([page.at(), page.href(), page.drawers()]).toEqual([0, "/", 0]);
		expect(page.own).toEqual([false, true]);
	});

	test("the second time too", () => {
		const page = tab();
		follow(page, "/items");
		page.back();
		page.run();
		follow(page, "/live");
		page.back();
		page.run();
		expect([page.at(), page.drawers()]).toEqual([0, 0]);
	});

	test("and when a drawer over a drawer was left", () => {
		const page = tab();
		const under = drawer(page);
		const over = drawer(page);
		page.stack.leave();
		over.close();
		under.close();
		page.after(300, () =>
			page.history.pushState({ __NA: true, rnKey: "items" }, "", "/items")
		);
		page.run();
		page.back();
		page.run();
		expect([page.at(), page.drawers()]).toEqual([0, 0]);
	});

	test("at once after the page came", () => {
		const page = tab();
		const menu = drawer(page);
		page.stack.leave();
		menu.close();
		page.after(20, () =>
			page.history.pushState({ __NA: true, rnKey: "items" }, "", "/items")
		);
		page.after(40, () => page.back());
		page.run();
		expect([page.at(), page.drawers()]).toEqual([0, 0]);
	});

	test("Forward still gets to the page after it", () => {
		const page = tab();
		follow(page, "/items");
		page.back();
		page.run();
		page.land(1);
		page.run();
		expect(page.at()).toBe(1);
		page.land(2);
		page.run();
		expect(page.href()).toBe("/items");
		page.back();
		page.run();
		expect(page.at()).toBe(0);
	});
});

describe("a drawer and the page's address", () => {
	test("a link out of a drawer is not undone", () => {
		const page = tab();
		const menu = drawer(page);
		menu.close();
		page.history.pushState({ __NA: true, rnKey: "next" }, "", "/items");
		page.run();
		expect(page.href()).toBe("/items");
	});

	test("nor a link to a page that takes a while to load", () => {
		const page = tab();
		const menu = drawer(page);
		page.stack.leave();
		menu.close();
		page.after(3000, () =>
			page.history.pushState({ __NA: true, rnKey: "live" }, "", "/live")
		);
		page.run();
		expect([page.href(), page.size()]).toEqual(["/live", 3]);
		expect(page.own).toEqual([]);
	});

	test("nor one that a slow phone needs 20 seconds for (#587)", () => {
		const page = tab();
		const menu = drawer(page);
		page.stack.leave();
		menu.close();
		page.after(20_000, () =>
			page.history.pushState({ __NA: true, rnKey: "live" }, "", "/live")
		);
		page.run();
		expect([page.href(), page.size()]).toEqual(["/live", 3]);
		expect(page.own).toEqual([]);
	});

	test("a step back that a slow phone holds is still the drawer's own", () => {
		const page = tab("/", 6000);
		drawer(page).close();
		const late: ReturnType<typeof drawer>[] = [];
		page.after(3000, () => late.push(drawer(page)));
		page.run();
		// The router never hears of it, and the drawer opened since stays.
		expect(page.own).toEqual([true]);
		expect(late.map((one) => one.open)).toEqual([true]);
		expect([page.at(), page.drawers()]).toEqual([1, 1]);
	});

	test("a link that goes nowhere still takes the drawer's entry off", () => {
		const page = tab();
		const menu = drawer(page);
		page.stack.leave();
		menu.close();
		page.run();
		expect([page.at(), page.drawers()]).toEqual([0, 0]);
	});

	test("the address a drawer changed stays when the drawer is gone", () => {
		const page = tab("/play/missions");
		const picker = drawer(page);
		page.history.replaceState(page.history.state, "", "/play/raid");
		picker.close();
		page.run();
		expect([page.at(), page.href()]).toEqual([0, "/play/raid"]);
		expect(page.own).toEqual([true]);
	});

	test("a visitor's Back to another page is never kept from the router", () => {
		const page = tab();
		page.history.pushState({ __NA: true, rnKey: "items" }, "", "/items");
		drawer(page).close();
		// Both steps land as one, on the page before.
		page.onAsked(() => page.land(0));
		page.run();
		expect(page.own[0]).toBe(false);
	});
});

test("odd states read as no drawers", () => {
	expect(drawersIn(null)).toEqual([]);
	expect(drawersIn("x")).toEqual([]);
	expect(drawersIn({ rnDrawers: [1, "a"] })).toEqual(["a"]);
});

test("the docs site has the same drawer stack", () => {
	const root = join(import.meta.dir, "../../../..");
	const read = (path: string) => readFileSync(join(root, path), "utf8");
	expect(read("apps/fumadocs/src/lib/drawer-stack.ts")).toBe(
		read("packages/ui/src/lib/drawer-stack.ts")
	);
});
