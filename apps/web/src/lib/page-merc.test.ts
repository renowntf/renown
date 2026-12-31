import { beforeEach, describe, expect, test } from "bun:test";

import { forgetPageMerc, isOtherMerc, meetMerc } from "./page-merc";

// A page that stays open while another tab signs in and out. Made-up ids.

let loads = 0;
const hear = (userId: string | null) =>
	meetMerc(userId, () => {
		loads += 1;
	});

beforeEach(() => {
	forgetPageMerc();
	loads = 0;
});

describe("whose page this is", () => {
	test("another merc loads the page again, once", () => {
		hear("one");
		expect(isOtherMerc("two")).toBe(true);
		hear("two");
		hear("two");
		expect(loads).toBe(1);
		expect(isOtherMerc("two")).toBe(true);
	});

	test("so does one who signs in after a sign-out in another tab", () => {
		hear("one");
		hear(null);
		expect(loads).toBe(0);
		hear("two");
		expect(loads).toBe(1);
	});

	test("a sign-out alone, or the same merc again, changes nothing", () => {
		hear(null);
		hear("one");
		hear(null);
		expect(isOtherMerc(null)).toBe(false);
		hear("one");
		expect(isOtherMerc("one")).toBe(false);
		expect(loads).toBe(0);
	});

	test("the first merc on a guest's page needs no new page", () => {
		hear(null);
		expect(isOtherMerc("one")).toBe(false);
		hear("one");
		expect(loads).toBe(0);
	});

	test("nor does the next one after a sign-out on the page itself", () => {
		hear("one");
		forgetPageMerc();
		hear(null);
		expect(isOtherMerc("two")).toBe(false);
		hear("two");
		expect(loads).toBe(0);
	});

	test("a page that stayed is the first merc's when they come back", () => {
		hear("one");
		hear("two");
		hear("one");
		expect(isOtherMerc("one")).toBe(false);
		hear("two");
		expect(loads).toBe(2);
	});
});
