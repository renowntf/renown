import { beforeAll, describe, expect, test } from "bun:test";

import type * as SearchModule from "./admin-player-search";

let search: typeof SearchModule;

beforeAll(async () => {
	// The web env needs an API address to load.
	process.env.NEXT_PUBLIC_SERVER_URL = "http://localhost:8787";
	search = await import("./admin-player-search");
});

describe("What the player search asks for", () => {
	test("a profile link becomes the Steam ID in it", () => {
		const id = "76561198000000000";
		for (const typed of [
			`https://steamcommunity.com/profiles/${id}`,
			`http://www.steamcommunity.com/profiles/${id}/`,
			`  steamcommunity.com/profiles/${id}?l=english `,
		]) {
			expect(search.searchText(typed)).toBe(id);
		}
	});

	test("a name or a bare Steam ID is asked as typed, without the edges", () => {
		expect(search.searchText("  Heavy Dan ")).toBe("Heavy Dan");
		expect(search.searchText("76561198000000000")).toBe("76561198000000000");
		expect(search.searchText("https://steamcommunity.com/id/dan")).toBe(
			"https://steamcommunity.com/id/dan"
		);
	});
});
