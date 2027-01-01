import { describe, expect, test } from "bun:test";

import {
	claimReload,
	deployedBuild,
	isBuiltCodeUrl,
	isEditable,
	isStaleCodeError,
	nextReload,
	type ReloadMarks,
	sameScreen,
	shouldReloadNow,
} from "./fresh-build";
import { memoryMarks } from "./test-marks";

const throwing: ReloadMarks = {
	getItem: () => {
		throw new Error("SecurityError");
	},
	setItem: () => undefined,
};
const forgetful: ReloadMarks = {
	getItem: () => null,
	setItem: () => undefined,
};

describe("claimReload", () => {
	test("allows one reload for a newer build, then none", () => {
		const marks = memoryMarks();
		expect(claimReload(marks, "b2")).toBe(true);
		expect(claimReload(marks, "b2")).toBe(false);
		expect(claimReload(marks, "b3")).toBe(true);
		expect(marks.keys()).toEqual([
			"renown-reload:deploy:b2",
			"renown-reload:deploy:b3",
		]);
	});

	test("a deploy's reload stays the only one, however long ago", () => {
		const marks = memoryMarks();
		marks.setItem("renown-reload:deploy:b2", "0");
		expect(claimReload(marks, "b2")).toBe(false);
	});

	test("storage that throws or forgets allows no reload, so nothing loops", () => {
		expect(claimReload(throwing, "b")).toBe(false);
		expect(claimReload(forgetful, "b")).toBe(false);
	});
});

describe("nextReload", () => {
	test("at once, after 4 and after 15 seconds, then never", () => {
		const marks = memoryMarks();
		const waits = [1, 2, 3, 4, 5].map(() => nextReload(marks, "b1"));
		expect(waits).toEqual([0, 4000, 15_000, null, null]);
		expect(marks.keys()).toEqual(["renown-reload:stale-code:b1"]);
	});

	test("another build starts from the first one", () => {
		const marks = memoryMarks();
		nextReload(marks, "b1");
		expect(nextReload(marks, "b2")).toBe(0);
	});

	test("one from over five minutes ago does not count", () => {
		const marks = memoryMarks();
		const ago = (seconds: number) => String(Date.now() - seconds * 1000);
		marks.setItem(
			"renown-reload:stale-code:b1",
			[ago(360), ago(350), ago(20)].join(",")
		);
		expect(nextReload(marks, "b1")).toBe(4000);
	});

	test("a clock that was set back allows no more than three", () => {
		const marks = memoryMarks();
		const later = String(Date.now() + 3_600_000);
		marks.setItem(
			"renown-reload:stale-code:b1",
			[later, later, later].join(",")
		);
		expect(nextReload(marks, "b1")).toBeNull();
	});

	test("storage that throws or forgets allows none", () => {
		expect(nextReload(throwing, "b")).toBeNull();
		expect(nextReload(forgetful, "b")).toBeNull();
	});
});

describe("isStaleCodeError", () => {
	test("knows the browsers' and Next's words for a missing chunk", () => {
		const chunk = new Error(
			"Loading chunk 4821 failed.\n(error: /_next/static/x.js)"
		);
		chunk.name = "ChunkLoadError";
		expect(isStaleCodeError(chunk)).toBe(true);
		expect(isStaleCodeError({ name: "ChunkLoadError" })).toBe(true);
		expect(
			isStaleCodeError(new Error("Loading CSS chunk app/play failed"))
		).toBe(true);
		expect(
			isStaleCodeError(
				new TypeError(
					"Failed to fetch dynamically imported module: https://renown.tf/_next/static/chunks/a.js"
				)
			)
		).toBe(true);
		expect(
			isStaleCodeError(
				new TypeError("error loading dynamically imported module")
			)
		).toBe(true);
		expect(
			isStaleCodeError(new TypeError("Importing a module script failed."))
		).toBe(true);
		expect(
			isStaleCodeError("Uncaught ChunkLoadError: Loading chunk 7 failed")
		).toBe(true);
	});

	test("leaves every other error alone", () => {
		expect(isStaleCodeError(new Error("Failed to fetch"))).toBe(false);
		expect(isStaleCodeError(new TypeError("x is undefined"))).toBe(false);
		expect(isStaleCodeError(null)).toBe(false);
		expect(isStaleCodeError(undefined)).toBe(false);
		expect(isStaleCodeError(42)).toBe(false);
		expect(isStaleCodeError({ message: 7 })).toBe(false);
	});
});

describe("isBuiltCodeUrl", () => {
	const origin = "https://renown.tf";
	test("only the site's own built code", () => {
		expect(
			isBuiltCodeUrl("https://renown.tf/_next/static/chunks/a.js", origin)
		).toBe(true);
		expect(isBuiltCodeUrl("/_next/static/css/b.css", origin)).toBe(true);
		expect(isBuiltCodeUrl("https://data.amajor.ai/js/script.js", origin)).toBe(
			false
		);
		expect(
			isBuiltCodeUrl("https://evil.example/_next/static/a.js", origin)
		).toBe(false);
		expect(isBuiltCodeUrl("/assets/a.png", origin)).toBe(false);
	});
});

describe("deployedBuild", () => {
	test("reads the build of a /version.json answer", () => {
		expect(deployedBuild({ build: "mx1abc" })).toBe("mx1abc");
	});

	test("anything else is no answer", () => {
		expect(deployedBuild(null)).toBe(null);
		expect(deployedBuild("mx1abc")).toBe(null);
		expect(deployedBuild({ build: "" })).toBe(null);
		expect(deployedBuild({ build: 5 })).toBe(null);
		expect(deployedBuild({ build: "x".repeat(300) })).toBe(null);
	});
});

describe("shouldReloadNow", () => {
	const busy = {
		editing: false,
		held: false,
		justLoaded: false,
		navigated: false,
		unsaved: false,
	};

	test("waits while the player stays on the same screen, idle or not", () => {
		expect(shouldReloadNow(busy)).toBe(false);
	});

	test("reloads when the player changes screen or the page just loaded", () => {
		expect(shouldReloadNow({ ...busy, justLoaded: true })).toBe(true);
		expect(shouldReloadNow({ ...busy, navigated: true })).toBe(true);
	});

	test("never while typing, with typing not sent, or in the queue", () => {
		const ready = { ...busy, justLoaded: true, navigated: true };
		expect(shouldReloadNow({ ...ready, editing: true })).toBe(false);
		expect(shouldReloadNow({ ...ready, unsaved: true })).toBe(false);
		expect(shouldReloadNow({ ...ready, held: true })).toBe(false);
	});
});

describe("isEditable", () => {
	test("text fields, menus and editable areas", () => {
		expect(isEditable({ tagName: "INPUT" })).toBe(true);
		expect(isEditable({ tagName: "textarea" })).toBe(true);
		expect(isEditable({ tagName: "SELECT" })).toBe(true);
		expect(isEditable({ isContentEditable: true, tagName: "DIV" })).toBe(true);
	});

	test("anything else", () => {
		expect(isEditable(null)).toBe(false);
		expect(isEditable({ tagName: "BUTTON" })).toBe(false);
		expect(isEditable({ isContentEditable: false, tagName: "BODY" })).toBe(
			false
		);
	});
});

describe("sameScreen", () => {
	test("another playlist of the lobby is no other screen", () => {
		expect(sameScreen("/play", "/play/expeditions")).toBe(true);
		expect(sameScreen("/play/drop-in", "/play/expeditions")).toBe(true);
		expect(sameScreen("/store", "/store")).toBe(true);
	});

	test("another tab or page is", () => {
		expect(sameScreen("/play/expeditions", "/loadout")).toBe(false);
		expect(sameScreen("/", "/store")).toBe(false);
		expect(sameScreen("/play", "/player")).toBe(false);
	});
});
