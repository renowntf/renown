import { beforeEach, describe, expect, test } from "bun:test";

import {
	addCrumb,
	apiCrumbText,
	clickCrumbText,
	ERROR_ID,
	LAST_ERROR_FRESH_MS,
	lastErrorId,
	MAX_CRUMBS,
	MAX_REQUEST_IDS,
	newErrorId,
	noteLastError,
	noteRequestId,
	readCrumbs,
	readRequestIds,
	type TrailStore,
} from "./trace-trail";

let store: TrailStore;

beforeEach(() => {
	const items = new Map<string, string>();
	store = {
		getItem: (key) => items.get(key) ?? null,
		setItem: (key, value) => {
			items.set(key, value);
		},
	};
});

describe("The trail of a player's last steps", () => {
	test("gives error ids a player can read out", () => {
		for (let index = 0; index < 50; index += 1) {
			expect(newErrorId()).toMatch(ERROR_ID);
		}
		expect(newErrorId(() => 0)).toBe("E-22222222");
	});

	test("keeps the last steps, once each in a row", () => {
		for (let index = 0; index < MAX_CRUMBS + 5; index += 1) {
			addCrumb(store, "nav", `/page-${index}`, index);
		}
		addCrumb(store, "nav", `/page-${MAX_CRUMBS + 4}`, 99);
		addCrumb(store, "click", "   ", 100);
		const crumbs = readCrumbs(store);
		expect(crumbs).toHaveLength(MAX_CRUMBS);
		expect(crumbs[0]?.text).toBe("/page-5");
		expect(crumbs.at(-1)).toEqual({
			at: MAX_CRUMBS + 4,
			text: `/page-${MAX_CRUMBS + 4}`,
			type: "nav",
		});
	});

	test("keeps request ids newest last, each once, never junk", () => {
		for (let index = 0; index < MAX_REQUEST_IDS + 3; index += 1) {
			noteRequestId(store, `req-0000-${index}`);
		}
		noteRequestId(store, "req-0000-5");
		noteRequestId(store, "no spaces <allowed>");
		const ids = readRequestIds(store);
		expect(ids).toHaveLength(MAX_REQUEST_IDS);
		expect(ids.at(-1)).toBe("req-0000-5");
		expect(ids).not.toContain("req-0000-0");
	});

	test("attaches the last error to a report while it is fresh", () => {
		noteLastError(store, "E-7KQ2M9XA", 1000);
		expect(lastErrorId(store, 1000 + LAST_ERROR_FRESH_MS)).toBe("E-7KQ2M9XA");
		expect(lastErrorId(store, 1001 + LAST_ERROR_FRESH_MS)).toBeNull();
	});

	test("survives storage that holds junk or refuses", () => {
		store.setItem("rn-trace-crumbs", "{not json");
		expect(readCrumbs(store)).toEqual([]);
		expect(readCrumbs(null)).toEqual([]);
		addCrumb(null, "nav", "/");
	});

	test("names API calls with status and request id, quiet polls left out", () => {
		const url = (path: string) => new URL(`https://api.renown.tf${path}`);
		expect(
			apiCrumbText("post", url("/api/renown/party"), 500, "0f6e2c1a-77aa-4c3b")
		).toBe("POST /api/renown/party 500 0f6e2c1a-77aa-4c3b");
		expect(apiCrumbText("GET", url("/api/renown/live"), 200, null)).toBeNull();
		expect(apiCrumbText("GET", url("/api/renown/live"), 503, null)).toBe(
			"GET /api/renown/live 503"
		);
		expect(apiCrumbText("GET", url("/api/renown/me"), 0, null)).toBe(
			"GET /api/renown/me failed"
		);
	});

	test("names a press by its control, never by a field's value", () => {
		expect(
			clickCrumbText({
				ariaLabel: null,
				tag: "button",
				testId: null,
				text: "  Find a\n game ",
			})
		).toBe('button "Find a game"');
		expect(
			clickCrumbText({ ariaLabel: "Close", tag: "a", testId: null, text: "x" })
		).toBe('a "Close"');
		expect(
			clickCrumbText({ ariaLabel: null, tag: "button", testId: null, text: "" })
		).toBeNull();
	});
});
