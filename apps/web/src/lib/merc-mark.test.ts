import { afterEach, describe, expect, test } from "bun:test";

import {
	isMercMarked,
	LAST_PLAYER_KEY,
	MERC_MARK,
	markMerc,
	mercBootScript,
} from "./merc-mark";

describe("mercBootScript", () => {
	/** Runs the line against stored values; the marks it set on <html>. */
	function run(stored: Record<string, string>, throws = false): string[] {
		const marks: string[] = [];
		const localStorage = {
			getItem: (key: string) => {
				if (throws) {
					throw new Error("private mode");
				}
				return stored[key] ?? null;
			},
		};
		const document = {
			documentElement: { setAttribute: (name: string) => marks.push(name) },
		};
		new Function("localStorage", "document", mercBootScript())(
			localStorage,
			document
		);
		return marks;
	}

	test("marks a merc who was signed in here last", () => {
		expect(run({ [LAST_PLAYER_KEY]: "player-1" })).toEqual([MERC_MARK]);
	});

	test("leaves a visitor and a browser without storage alone", () => {
		expect(run({})).toEqual([]);
		expect(run({}, true)).toEqual([]);
	});
});

describe("the mark on the page", () => {
	const realDocument = globalThis.document;

	afterEach(() => {
		globalThis.document = realDocument;
	});

	test("follows the finished session check", () => {
		const marks = new Set<string>();
		globalThis.document = {
			documentElement: {
				hasAttribute: (name: string) => marks.has(name),
				toggleAttribute: (name: string, on: boolean) =>
					on ? marks.add(name) : marks.delete(name),
			},
		} as unknown as typeof document;
		expect(isMercMarked()).toBe(false);
		markMerc(true);
		expect(isMercMarked()).toBe(true);
		markMerc(false);
		expect(isMercMarked()).toBe(false);
	});
});
