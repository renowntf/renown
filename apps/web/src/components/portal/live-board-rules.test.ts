import { beforeAll, describe, expect, test } from "bun:test";

import type * as RulesModule from "./live-board-rules";

// The live board's title: the mission and its map, each named once.

let boardTitle: typeof RulesModule.boardTitle;

beforeAll(async () => {
	process.env.NEXT_PUBLIC_SERVER_URL = "http://localhost:8787";
	({ boardTitle } = await import("./live-board-rules"));
}, 30_000);

describe("the live board's title", () => {
	test("a mission is the title, and its map a fact under it", () => {
		expect(boardTitle("Disintegration", "Decoy")).toEqual({
			onMap: "Decoy",
			title: "Disintegration",
		});
	});

	test("a mode without missions names its map once", () => {
		expect(boardTitle("", "Mannworks")).toEqual({
			onMap: null,
			title: "Mannworks",
		});
		expect(boardTitle("Mannworks", "Mannworks")).toEqual({
			onMap: null,
			title: "Mannworks",
		});
	});
});
