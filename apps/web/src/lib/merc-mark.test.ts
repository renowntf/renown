import { describe, expect, test } from "bun:test";

import { LAST_PLAYER_KEY, MERC_MARK, mercBootScript } from "./merc-mark";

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
