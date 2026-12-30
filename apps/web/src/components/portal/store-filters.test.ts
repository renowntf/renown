import {
	afterAll,
	beforeAll,
	beforeEach,
	describe,
	expect,
	test,
} from "bun:test";

import { firstPageSearch, openingShelf, shelfSearch } from "./store-filters";
import { changeShelf, shelfNow } from "./use-shelf-filters";

// The store's class, order and page: kept in the address and the browser, and
// a link's own win.

describe("the filters a shelf opens with", () => {
	test("a link wins over the kept ones", () => {
		expect(openingShelf("?class=medic&page=3", "?class=spy&sort=low")).toEqual({
			classId: "medic",
			page: 2,
			sort: "new",
		});
	});

	test("the kept ones come back without a link", () => {
		expect(openingShelf("?item=hat-a", "?class=spy&sort=low")).toEqual({
			classId: "spy",
			page: 0,
			sort: "low",
		});
	});

	test("words that are no filter change nothing", () => {
		for (const search of ["", "?class=civilian&sort=9&page=-2", "?page=x"]) {
			expect(openingShelf(search, null)).toEqual({
				classId: "all",
				page: 0,
				sort: "new",
			});
		}
	});
});

describe("the address", () => {
	test("keeps what is not a filter", () => {
		expect(
			shelfSearch("?item=hat-a&page=4", {
				classId: "medic",
				page: 1,
				sort: "low",
			})
		).toBe("?item=hat-a&class=medic&sort=low&page=2");
	});

	test("another shelf opens on its first page with the same filters", () => {
		expect(firstPageSearch("?class=medic&page=4")).toBe("?class=medic");
		expect(firstPageSearch("?item=hat-a")).toBe("?item=hat-a");
	});
});

describe("picking a filter", () => {
	const was = Object.getOwnPropertyDescriptor(globalThis, "window");
	const kept = new Map<string, string>();
	const page = {
		history: {
			replaceState: (_state: unknown, _title: string, next: string) => {
				const { hash, pathname, search } = new URL(next, "http://localhost");
				page.location = { hash, pathname, search };
			},
			state: null,
		},
		localStorage: {
			getItem: (key: string) => kept.get(key) ?? null,
			setItem: (key: string, value: string) => kept.set(key, value),
		},
		location: { hash: "#hat", pathname: "/mann-co", search: "" },
	};

	beforeAll(() => {
		Object.defineProperty(globalThis, "window", {
			configurable: true,
			value: page,
			writable: true,
		});
	});

	beforeEach(() => {
		page.location = { hash: "#hat", pathname: "/mann-co", search: "" };
	});

	afterAll(() => {
		if (was) {
			Object.defineProperty(globalThis, "window", was);
		} else {
			Reflect.deleteProperty(globalThis, "window");
		}
	});

	test("puts it in the address, so a refresh shows the same page", () => {
		changeShelf({ classId: "medic" });
		changeShelf({ sort: "low" });
		changeShelf({ page: 2 });
		expect(page.location).toEqual({
			hash: "#hat",
			pathname: "/mann-co",
			search: "?class=medic&sort=low&page=3",
		});
		expect(shelfNow()).toBe("?class=medic&sort=low&page=3");
	});

	test("a new filter opens the first page", () => {
		changeShelf({ page: 2 });
		changeShelf({ classId: "spy" });
		expect(openingShelf(page.location.search, null).page).toBe(0);
	});

	test("the class and order are there on the next visit, the page is not", () => {
		changeShelf({ classId: "medic", page: 2, sort: "low" });
		page.location = { hash: "", pathname: "/mann-co", search: "" };
		expect(shelfNow()).toBe("?class=medic&sort=low");
		expect([...kept.values()]).toEqual(["?class=medic&sort=low"]);
	});

	test("every class again is kept too", () => {
		changeShelf({ classId: "medic" });
		changeShelf({ classId: "all", sort: "new" });
		expect(shelfNow()).toBe("");
	});
});
