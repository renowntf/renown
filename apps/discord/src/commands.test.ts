import { beforeEach, describe, expect, test } from "bun:test";
import { DEFAULT_ADMIN_CONFIG, getPlaylistStates } from "@renown/game-data";

import {
	type Interaction,
	type InteractionResponse,
	InteractionType,
	ResponseType,
} from "./discord-api";
import {
	ADA_DISCORD,
	ada,
	ben,
	command,
	embedsOf,
	type FakeState,
	fakeState,
	isRefusal,
	messageOf,
	runOn,
	SITE,
	STRANGER_DISCORD,
	textOf,
} from "./fakes";
import {
	INVALID,
	NOT_FOUND,
	NOT_LINKED_OTHER,
	NOT_LINKED_SELF,
} from "./player";
import { LINK_SOON, UNAVAILABLE } from "./reply";

// The bot's command handlers on fake data: answers, empty states, unknown
// players and board filters. The Locker commands are in locker.test.ts.

let state: FakeState;

beforeEach(() => {
	state = fakeState();
});

function run(interaction: Interaction): Promise<InteractionResponse> {
	return runOn(state, interaction);
}

describe("dispatch", () => {
	test("a ping answers pong", async () => {
		expect(await run({ id: "1", type: InteractionType.Ping })).toEqual({
			type: ResponseType.Pong,
		});
	});

	test("an unknown command, or a name from Object's prototype, is refused", async () => {
		for (const name of ["nope", "constructor", "__proto__", "toString"]) {
			const response = await run(command(name));
			expect(isRefusal(response)).toBe(true);
			expect(textOf(response)).toContain("does not know that command");
		}
	});

	test("no answer ever pings anyone", async () => {
		const response = await run(command("rank", { player: ben.steamId }));
		expect(messageOf(response).allowed_mentions).toEqual({ parse: [] });
	});

	test("a failing read answers 'try again', only to the caller", async () => {
		state.down = true;
		const response = await run(command("rank", { player: ada.steamId }));
		expect(isRefusal(response, UNAVAILABLE)).toBe(true);
	});

	test("/link and /unlink say linking opens soon", async () => {
		for (const name of ["link", "unlink"]) {
			expect(isRefusal(await run(command(name)), LINK_SOON)).toBe(true);
		}
	});
});

describe("/rank", () => {
	test("answers career, prestige, season, places and the flag", async () => {
		const response = await run(command("rank", { player: ada.steamId }));
		const [embed] = embedsOf(response);
		expect(messageOf(response).flags).toBeUndefined();
		expect(embed?.title).toBe("🇸🇬 Example Ada");
		expect(embed?.url).toBe(`${SITE}/records/player/${ada.steamId}`);
		const text = textOf(response);
		expect(text).toContain("Level **42**");
		expect(text).toContain("Level **17**");
		expect(text).toContain("Career: 3rd");
		expect(text).toContain("Season 1: not ranked");
		expect(text).toContain("★★");
	});

	test("no player: the caller's linked merc", async () => {
		const [embed] = embedsOf(await run(command("rank")));
		expect(embed?.title).toContain("Example Ada");
	});

	test("no player and no link: says how to name one", async () => {
		const response = await run(command("rank", {}, STRANGER_DISCORD));
		expect(isRefusal(response, NOT_LINKED_SELF)).toBe(true);
	});

	test("a mention of a linked user, and of one who is not", async () => {
		const linked = await run(command("rank", { player: `<@${ADA_DISCORD}>` }));
		expect(embedsOf(linked)[0]?.title).toContain("Example Ada");
		const unlinked = await run(
			command("rank", { player: `<@!${STRANGER_DISCORD}>` })
		);
		expect(isRefusal(unlinked, NOT_LINKED_OTHER)).toBe(true);
	});

	test("Steam links, vanity names and old Steam ids find the merc", async () => {
		for (const player of [
			`https://steamcommunity.com/profiles/${ada.steamId}/`,
			"steamcommunity.com/id/ExampleAda",
			"exampleada",
			`${SITE}/records/player/${ada.steamId}`,
			// 76561198000007001 - 76561197960265728 = 39741273 = 2 * 19870636 + 1
			"STEAM_0:1:19870636",
			"[U:1:39741273]",
		]) {
			const [embed] = embedsOf(await run(command("rank", { player })));
			expect(embed?.title).toContain("Example Ada");
		}
	});

	test("an unknown player is not found; nonsense is refused", async () => {
		const unknown = await run(command("rank", { player: "76561198000009999" }));
		expect(isRefusal(unknown, NOT_FOUND)).toBe(true);
		const vanity = await run(command("rank", { player: "nobody-here" }));
		expect(isRefusal(vanity, NOT_FOUND)).toBe(true);
		const nonsense = await run(command("rank", { player: "hello there!" }));
		expect(isRefusal(nonsense, INVALID)).toBe(true);
		const otherSite = await run(
			command("rank", { player: "https://steamcommunity.com/groups/example" })
		);
		expect(isRefusal(otherSite, INVALID)).toBe(true);
	});

	test("a merc's name can neither format the answer nor mention anyone", async () => {
		const [embed] = embedsOf(
			await run(command("rank", { player: ben.steamId }))
		);
		expect(embed?.title).toContain("Example \\*Ben\\* \\<\\@1\\>");
	});
});

describe("/leaderboard", () => {
	const rows = [
		{
			country: "SG",
			displayName: "Example Ada",
			place: 1,
			unit: "level",
			value: 90,
			classId: "soldier",
		},
		{
			country: "DE",
			displayName: "Example Cid",
			place: 2,
			unit: "level",
			value: 80,
		},
		{
			country: "SG",
			displayName: "Example Dee",
			place: 3,
			unit: "level",
			value: 70,
		},
	];

	test("the season board by default, top 10 with medals", async () => {
		state.boards.set(
			"season",
			Array.from({ length: 12 }, (_, index) => ({
				displayName: `Example ${index + 1}`,
				place: index + 1,
				unit: "level",
				value: 100 - index,
			}))
		);
		const [embed] = embedsOf(await run(command("leaderboard")));
		expect(embed?.title).toBe("Board season");
		const lines = embed?.description?.split("\n") ?? [];
		expect(lines).toHaveLength(10);
		expect(lines[0]).toBe("🥇 Example 1 **Lv 100**");
		expect(lines[3]).toBe("`#4` Example 4 **Lv 97**");
		expect(embed?.url).toBe(`${SITE}/records`);
	});

	test("the country filter keeps that country's mercs, with flags", async () => {
		state.boards.set("career", rows);
		const [embed] = embedsOf(
			await run(command("leaderboard", { board: "career", country: "sg" }))
		);
		expect(embed?.title).toBe("Board career 🇸🇬 SG");
		expect(embed?.description).toBe(
			"🥇 🇸🇬 Example Ada **Lv 90**\n🥉 🇸🇬 Example Dee **Lv 70**"
		);
		expect(embed?.thumbnail?.url).toBe(`${SITE}/assets/tf2/class-soldier.png`);
	});

	test("a country with nobody on the board, and an empty board", async () => {
		state.boards.set("career", rows);
		const none = embedsOf(
			await run(command("leaderboard", { board: "career", country: "FR" }))
		)[0];
		expect(none?.description).toBe(
			"No mercs from this country on this board yet."
		);
		const empty = embedsOf(
			await run(command("leaderboard", { board: "wave" }))
		)[0];
		expect(empty?.description).toBe(
			"Nobody is on this board yet. Be the first."
		);
	});

	test("an API without country boards says they open soon", async () => {
		state.countries = false;
		const response = await run(command("leaderboard", { country: "SG" }));
		expect(isRefusal(response, "Country boards open soon.")).toBe(true);
	});

	test("a board the API does not have yet is closed", async () => {
		state.closedBoards.add("map");
		const response = await run(
			command("leaderboard", { board: "map", map: "mvm_decoy" })
		);
		expect(isRefusal(response, "That board is not open yet.")).toBe(true);
	});

	test("missing or bad filters are refused before any read", async () => {
		const cases: [Record<string, string>, string][] = [
			[{ board: "class" }, "Pick a class for this board."],
			[{ board: "quartermaster" }, "Pick a class for this board."],
			[{ board: "weapon" }, "Name a weapon for this board."],
			[{ board: "clear" }, "Name a mission for timed clears."],
			[{ board: "map" }, "Name a map for this board."],
			[{ board: "elo" }, "No such board."],
			[{ country: "SGP" }, "A country is two letters, such as SG or DE."],
			[{ board: "class", class: "civilian" }, "No such class."],
			[
				{ board: "weapon", weapon: "Rocket Launcher!" },
				"A weapon is its id, such as rocket-launcher.",
			],
		];
		state.down = true;
		for (const [options, line] of cases) {
			expect(isRefusal(await run(command("leaderboard", options)), line)).toBe(
				true
			);
		}
	});
});

describe("/profile and /stats", () => {
	test("the profile card: title, levels, titles, showcase, stats, link", async () => {
		const response = await run(command("profile", { player: ada.steamId }));
		const [embed] = embedsOf(response);
		expect(embed?.description).toBe("*Example Title*");
		const text = textOf(response);
		expect(text).toContain("Overtime, Veteran Soldier");
		expect(text).toContain("- Soldier mastery, rank 3");
		expect(text).toContain('"name":"Robots destroyed","value":"800"');
		expect(embed?.url).toBe(`${SITE}/records/player/${ada.steamId}`);
	});

	test("main stats, and a merc with no games yet", async () => {
		const played = textOf(await run(command("stats", { player: ada.steamId })));
		expect(played).toContain('"name":"Best wave","value":"31"');
		expect(played).toContain('"name":"Time played","value":"10h 0m"');
		const fresh = embedsOf(
			await run(command("stats", { player: ben.steamId }))
		)[0];
		expect(fresh?.description).toBe("No games on a Renown server yet.");
		expect(fresh?.fields).toEqual([]);
	});

	test("one class's stats with its icon", async () => {
		const response = await run(
			command("stats", { class: "soldier", player: ada.steamId })
		);
		const [embed] = embedsOf(response);
		expect(embed?.title).toBe("Example Ada: Soldier");
		expect(embed?.thumbnail?.url).toBe(`${SITE}/assets/tf2/class-soldier.png`);
		expect(textOf(response)).toContain("Rocket Launcher: Lv 9, Hale's Own");
		expect(
			isRefusal(
				await run(command("stats", { class: "civilian" })),
				"No such class."
			)
		).toBe(true);
	});
});

describe("/live and /playlist", () => {
	test("busy servers first, with wave and join line; empty servers left out", async () => {
		state.live = [
			{
				connectAddress: null,
				id: "a",
				label: "Example A",
				mapId: "mvm_decoy",
				maxPlayers: 6,
				mission: "Doe's Drill",
				mode: "rift",
				players: 2,
				status: "live",
				wave: 3,
			},
			{
				connectAddress: "203.0.113.5:27015",
				id: "b",
				label: "Example B",
				mapId: "mvm_rottenburg",
				maxPlayers: 10,
				mission: "Run in progress",
				mode: "expedition",
				players: 5,
				status: "live",
			},
			{
				connectAddress: null,
				id: "c",
				label: "Example C",
				mapId: "mvm_mannworks",
				maxPlayers: 6,
				mission: "",
				mode: "rift",
				players: 0,
				status: "quiet",
			},
		];
		const [embed] = embedsOf(await run(command("live")));
		expect(embed?.title).toBe("Live servers (2)");
		expect(embed?.fields?.map((field) => field.name)).toEqual([
			"Example B",
			"Example A",
		]);
		expect(embed?.fields?.[0]?.value).toContain("`connect 203.0.113.5:27015`");
		expect(embed?.fields?.[1]?.value).toContain("2/6 mercs, wave 3");
		expect(embed?.fields?.[1]?.value).toContain("Join from the Play page");
	});

	test("nobody on: an empty state", async () => {
		const [embed] = embedsOf(await run(command("live")));
		expect(embed?.description).toContain(
			"No mercs on a Renown server right now"
		);
	});

	test("every playlist with its live countdown", async () => {
		state.playlists = getPlaylistStates(
			new Date("2026-11-30T12:00:00Z"),
			DEFAULT_ADMIN_CONFIG
		);
		const embeds = embedsOf(await run(command("playlist")));
		expect(embeds.map((embed) => embed.title?.split(":")[0])).toEqual([
			"Missions",
			"Expeditions",
			"Blitz",
			"Elite Ops",
		]);
		for (const embed of embeds) {
			expect(embed.fields?.[0]?.value).toMatch(/^<t:\d+:R>$/);
		}
		expect(embeds[0]?.url).toBe(`${SITE}/play/missions`);
	});

	test("unreadable data answers 'try again'", async () => {
		state.live = null;
		state.playlists = null;
		expect(isRefusal(await run(command("live")), UNAVAILABLE)).toBe(true);
		expect(isRefusal(await run(command("playlist")), UNAVAILABLE)).toBe(true);
	});
});
