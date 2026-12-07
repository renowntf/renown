import { describe, expect, test } from "bun:test";

import {
	claimReload,
	deployedBuild,
	isBuiltCodeUrl,
	isEditable,
	isStaleCodeError,
	type ReloadMarks,
	reloadKey,
	shouldReloadNow,
} from "./fresh-build";

function memoryMarks(): ReloadMarks & { size: () => number } {
	const items = new Map<string, string>();
	return {
		getItem: (key) => items.get(key) ?? null,
		setItem: (key, value) => {
			items.set(key, value);
		},
		size: () => items.size,
	};
}

describe("claimReload", () => {
	test("allows one reload per reason and build, then none", () => {
		const marks = memoryMarks();
		const deploy = { build: "b2", kind: "deploy" } as const;
		expect(claimReload(marks, deploy)).toBe(true);
		expect(claimReload(marks, deploy)).toBe(false);
		expect(claimReload(marks, deploy)).toBe(false);
		expect(marks.size()).toBe(1);
	});

	test("a newer build, or another reason, gets its own reload", () => {
		const marks = memoryMarks();
		expect(claimReload(marks, { build: "b2", kind: "deploy" })).toBe(true);
		expect(claimReload(marks, { build: "b3", kind: "deploy" })).toBe(true);
		expect(claimReload(marks, { build: "b3", kind: "stale-code" })).toBe(true);
		expect(claimReload(marks, { build: "b3", kind: "old-worker" })).toBe(true);
		expect(claimReload(marks, { build: "b3", kind: "stale-code" })).toBe(false);
	});

	test("storage that throws or forgets allows no reload, so nothing loops", () => {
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
		expect(claimReload(throwing, { build: "b", kind: "deploy" })).toBe(false);
		expect(claimReload(forgetful, { build: "b", kind: "deploy" })).toBe(false);
	});

	test("keys name the reason and the build", () => {
		expect(reloadKey({ build: "abc", kind: "stale-code" })).toBe(
			"renown-reload:stale-code:abc"
		);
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
	const idle = { editing: false, held: false, hidden: false, navigated: false };

	test("waits while the page is shown and the player stays on the screen", () => {
		expect(shouldReloadNow(idle)).toBe(false);
	});

	test("reloads when the tab is hidden or the player changes screen", () => {
		expect(shouldReloadNow({ ...idle, hidden: true })).toBe(true);
		expect(shouldReloadNow({ ...idle, navigated: true })).toBe(true);
	});

	test("never while typing or in the queue", () => {
		expect(shouldReloadNow({ ...idle, editing: true, hidden: true })).toBe(
			false
		);
		expect(shouldReloadNow({ ...idle, held: true, navigated: true })).toBe(
			false
		);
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
