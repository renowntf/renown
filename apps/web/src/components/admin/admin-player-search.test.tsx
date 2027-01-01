import { beforeAll, describe, expect, test } from "bun:test";
import { type AdminPlayer, PLAYER_QUERY_MAX } from "@renown/game-data";
import { renderToStaticMarkup } from "react-dom/server";

import type * as SearchModule from "./admin-player-search";
import type * as PlayersModule from "./admin-players";

let search: typeof SearchModule;
let players: typeof PlayersModule;

beforeAll(async () => {
	// The web env needs an API address to load.
	process.env.NEXT_PUBLIC_SERVER_URL = "http://localhost:8787";
	search = await import("./admin-player-search");
	players = await import("./admin-players");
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

	test("the same words again are the same search, however they are typed", () => {
		const id = "76561198000000000";
		expect(search.sameSearch(" dan ", "dan")).toBe(true);
		expect(
			search.sameSearch(`https://steamcommunity.com/profiles/${id}`, id)
		).toBe(true);
		expect(search.sameSearch("dan", "dane")).toBe(false);
	});

	test("a text longer than the API takes is cut", () => {
		const link = `https://steamcommunity.com/id/dan?from=${"x".repeat(200)}`;
		expect(search.searchText(link)).toBe(link.slice(0, PLAYER_QUERY_MAX));
	});
});

describe("A merc the search found", () => {
	const row = (player: Partial<AdminPlayer>) =>
		renderToStaticMarkup(
			<players.PlayerResults
				buttons={() => null}
				onRetry={() => undefined}
				search={{
					customLink: false,
					players: [
						{
							banned: false,
							chatMute: null,
							image: null,
							joinedAt: null,
							lastGame: null,
							links: [],
							name: "Example Merc",
							pass: null,
							role: null,
							steamId: "76561198000000002",
							userId: null,
							...player,
						},
					],
					status: "done",
				}}
			/>
		);

	test("shows a ban, and the game servers of one that is not on all", () => {
		expect(row({})).not.toContain("Banned");
		expect(row({ banned: true })).toContain(">Banned</span>");
		expect(row({ banned: true, bannedOn: ["example-01"] })).toContain(
			">Banned on example-01</span>"
		);
	});

	test("says they played only when they did", () => {
		expect(row({})).toContain("No site account");
		expect(
			row({ lastGame: { at: "2026-12-01T12:00:00.000Z", serverId: null } })
		).toContain("Played only, no site account");
	});
});

describe("A player search that finds nobody", () => {
	const found = (customLink: boolean) =>
		renderToStaticMarkup(
			<players.PlayerResults
				buttons={() => null}
				onRetry={() => undefined}
				search={{ customLink, players: [], status: "done" }}
			/>
		);

	test("says which link works after a custom link", () => {
		expect(found(true)).toContain("steamcommunity.com/profiles/");
		expect(found(false)).toContain("No merc matches that.");
		expect(found(false)).not.toContain("profiles");
	});
});
