import { describe, expect, test } from "bun:test";

import {
	MATCH_SQUAD_MAX,
	type MatchSquadMerc,
	orderMatchSquad,
	parseMatchSquad,
	squadClassId,
} from "../src/squad";

// Example data only: the mercs below are made up.

function merc(fields: Partial<MatchSquadMerc> = {}): MatchSquadMerc {
	return {
		avatarUrl: null,
		classId: "soldier",
		damage: 100,
		displayName: "Example Merc",
		healing: 0,
		playerId: "76561198000000001",
		robots: 3,
		you: false,
		...fields,
	};
}

describe("The squad of a finished run", () => {
	test("an answer without a squad reads as an empty one", () => {
		for (const value of [undefined, null, "squad", {}, 4]) {
			expect(parseMatchSquad(value)).toEqual([]);
		}
	});

	test("a merc is read with class, numbers and picture", () => {
		const sent = merc({
			avatarUrl: "https://avatars.steamstatic.com/example.jpg",
			you: true,
		});
		expect(parseMatchSquad([sent])).toEqual([sent]);
	});

	test("what the site cannot show is dropped quietly", () => {
		const [read] = parseMatchSquad([
			{
				avatarUrl: "http://evil.example/a.png",
				classId: "civilian",
				damage: -5,
				displayName: "   ",
				healing: "lots",
				playerId: "76561198000000002",
				robots: 2.9,
				you: "yes",
			},
		]);
		expect(read).toEqual({
			avatarUrl: null,
			classId: null,
			damage: 0,
			displayName: "Merc",
			healing: null,
			playerId: "76561198000000002",
			robots: 2,
			you: false,
		});
	});

	test("an entry with no player id, or a second one of a merc, is left out", () => {
		const squad = parseMatchSquad([
			merc(),
			merc({ displayName: "Again" }),
			{ displayName: "Nobody" },
			null,
			merc({ playerId: "76561198000000003" }),
		]);
		expect(squad.map((entry) => entry.playerId)).toEqual([
			"76561198000000001",
			"76561198000000003",
		]);
	});

	test("only the first merc marked as the reader stays marked", () => {
		const squad = parseMatchSquad([
			merc({ playerId: "a" }),
			merc({ playerId: "b", you: true }),
			merc({ playerId: "c", you: true }),
		]);
		expect(squad.map((entry) => entry.you)).toEqual([false, true, false]);
	});

	test("no more mercs are read than the screen shows", () => {
		const many = Array.from({ length: 30 }, (_, index) =>
			merc({ playerId: `merc-${index}` })
		);
		expect(parseMatchSquad(many)).toHaveLength(MATCH_SQUAD_MAX);
	});

	test("the order is the scoreboard's: damage, unknown last, then name", () => {
		const ordered = orderMatchSquad([
			merc({ damage: null, displayName: "Old Server", playerId: "a" }),
			merc({ damage: 50, displayName: "Zed", playerId: "b" }),
			merc({ damage: 900, displayName: "Top", playerId: "c" }),
			merc({ damage: 50, displayName: "Abe", playerId: "d" }),
			merc({ damage: 0, displayName: "Zero", playerId: "e" }),
		]);
		expect(ordered.map((entry) => entry.displayName)).toEqual([
			"Top",
			"Abe",
			"Zed",
			"Zero",
			"Old Server",
		]);
	});

	test("the reader keeps a place in a squad too large to show", () => {
		const many = Array.from({ length: 14 }, (_, index) =>
			merc({ damage: 1000 - index, playerId: `merc-${index}` })
		);
		many.push(merc({ damage: 1, playerId: "reader", you: true }));
		const shown = orderMatchSquad(many);
		expect(shown).toHaveLength(MATCH_SQUAD_MAX);
		expect(shown.at(-1)?.playerId).toBe("reader");
		expect(shown[0]?.playerId).toBe("merc-0");
	});

	test("only the nine classes count as a class", () => {
		expect(squadClassId("demoman")).toBe("demoman");
		for (const value of ["Demoman", "demo", "civilian", "", null, 4]) {
			expect(squadClassId(value)).toBeNull();
		}
	});
});
