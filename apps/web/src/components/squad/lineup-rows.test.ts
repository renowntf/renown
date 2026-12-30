import { describe, expect, test } from "bun:test";

import {
	facingYaw,
	lineupRanks,
	lobbyColumnCap,
	lobbyFrontCap,
	lobbyOneRow,
	lobbyRanks,
	lowLobby,
	ONE_ROW_LEAST_COLUMN,
	ONE_ROW_ROOM_PX,
	placeInRanks,
	rankScale,
} from "./lineup-rows";

describe("lineupRanks", () => {
	test("a squad that fits stands in one row", () => {
		expect(lineupRanks(1, 5)).toEqual([1]);
		expect(lineupRanks(5, 5)).toEqual([5]);
		expect(lineupRanks(10, 10)).toEqual([10]);
	});

	test("the mercs who do not fit stand behind, in the gaps", () => {
		expect(lineupRanks(6, 5)).toEqual([5, 1]);
		expect(lineupRanks(7, 5)).toEqual([5, 2]);
		expect(lineupRanks(9, 5)).toEqual([5, 4]);
	});

	test("a rank never lines up exactly behind the one in front", () => {
		// Five behind five would hide: one steps further back.
		expect(lineupRanks(10, 5)).toEqual([5, 4, 1]);
		expect(lineupRanks(8, 5)).toEqual([5, 2, 1]);
	});

	test("a phone's lobby goes deeper instead of wider", () => {
		expect(lineupRanks(6, 3)).toEqual([3, 2, 1]);
		expect(lineupRanks(10, 3)).toEqual([3, 4, 3]);
	});

	test("past one row the front rank is odd, so one merc is its middle", () => {
		expect(lineupRanks(9, 4)[0]).toBe(3);
		expect(lineupRanks(9, 2)[0]).toBe(1);
	});

	test("on the lobby the front rank is odd even when everyone fits", () => {
		// Three mercs and a place to invite into: you in the exact middle.
		expect(lineupRanks(4, 5, true)).toEqual([3, 1]);
		expect(lineupRanks(4, 3, true)).toEqual([3, 1]);
		expect(lineupRanks(3, 5, true)).toEqual([3]);
		expect(lineupRanks(5, 5, true)).toEqual([5]);
		// A pair stands side by side.
		expect(lineupRanks(2, 5, true)).toEqual([2]);
		for (let count = 3; count <= 10; count += 1) {
			for (let cap = 1; cap <= 6; cap += 1) {
				const ranks = lineupRanks(count, cap, true);
				expect((ranks[0] as number) % 2).toBe(1);
				expect(ranks.reduce((sum, size) => sum + size, 0)).toBe(count);
			}
		}
	});

	test("nobody is lost, whatever the size", () => {
		for (let count = 1; count <= 10; count += 1) {
			for (let cap = 1; cap <= 6; cap += 1) {
				const ranks = lineupRanks(count, cap);
				expect(ranks.reduce((sum, size) => sum + size, 0)).toBe(count);
				expect(ranks.every((size) => size >= 1)).toBe(true);
			}
		}
	});
});

describe("lobbyFrontCap", () => {
	test("five across a desktop lobby, three across a phone", () => {
		expect(lobbyFrontCap(666)).toBe(5);
		expect(lobbyFrontCap(1200)).toBe(5);
		expect(lobbyFrontCap(390)).toBe(3);
		expect(lobbyFrontCap(330)).toBe(2);
	});

	test("before the width is known it assumes room", () => {
		expect(lobbyFrontCap(0)).toBe(5);
	});
});

describe("lobbyRanks", () => {
	test("a low, wide window stands every squad in one row", () => {
		// The squad's room of an 1100x700 window, and of one 820 wide.
		for (const width of [1100, 820, 761]) {
			for (let count = 1; count <= 10; count += 1) {
				expect(lobbyRanks(count, width, 320)).toEqual([count]);
			}
			// Ten places side by side still hold a name plate each.
			expect(width / 10.6).toBeGreaterThan(ONE_ROW_LEAST_COLUMN);
		}
	});

	test("a tall lobby, a phone and an unmeasured room keep their ranks", () => {
		// 1440x900, a tablet held upright, a phone, before it is measured.
		expect(lobbyRanks(10, 666, 806)).toEqual([5, 4, 1]);
		expect(lobbyRanks(10, 820, 674)).toEqual([5, 4, 1]);
		expect(lobbyRanks(10, 390, 420)).toEqual([3, 4, 3]);
		expect(lobbyRanks(10, 0, 0)).toEqual([5, 4, 1]);
		expect(lobbyRanks(4, 820, 674)).toEqual([3, 1]);
	});

	test("one row is for a room both low and wide", () => {
		expect(lowLobby(0)).toBe(false);
		expect(lowLobby(320)).toBe(true);
		expect(lowLobby(460)).toBe(false);
		expect(lobbyOneRow(1100, 320)).toBe(true);
		expect(lobbyOneRow(400, 320)).toBe(false);
		expect(lobbyOneRow(1100, 460)).toBe(false);
	});

	test("a phone stands in ranks upright and in one row held sideways", () => {
		expect(lobbyOneRow(390, 420)).toBe(false);
		expect(lobbyOneRow(340, 300)).toBe(false);
		// 844x390, 740x360 and 667x375, less the sheet beside the squad.
		expect(lobbyOneRow(520, 294)).toBe(true);
		expect(lobbyOneRow(400, 257)).toBe(true);
		expect(lobbyOneRow(360, 268)).toBe(true);
	});
});

describe("placeInRanks", () => {
	test("numbers each place in its rank, front rank first", () => {
		expect(placeInRanks([2, 1])).toEqual([
			{ nudge: 0, rank: 0, size: 2, spot: 0 },
			{ nudge: 0, rank: 0, size: 2, spot: 1 },
			{ nudge: 0, rank: 1, size: 1, spot: 0 },
		]);
	});

	test("on the lobby nobody stands straight behind the merc in the middle", () => {
		for (const place of placeInRanks([5, 4, 1], true)) {
			const x = place.spot - (place.size - 1) / 2 + place.nudge;
			if (place.rank > 0) {
				expect(Math.abs(x)).toBeGreaterThanOrEqual(0.5);
			}
		}
		// The front rank stays where the grid puts it.
		expect(placeInRanks([5], true).every((place) => place.nudge === 0)).toBe(
			true
		);
	});
});

describe("rankScale", () => {
	test("each rank behind is smaller", () => {
		expect(rankScale(0)).toBe(1);
		expect(rankScale(1)).toBeLessThan(1);
		expect(rankScale(2)).toBeLessThan(rankScale(1));
	});
});

describe("facingYaw", () => {
	test("a merc alone, or in the middle, keeps TF2's own turn to the left", () => {
		expect(facingYaw(-0.38, 0)).toBeCloseTo(-0.38);
		expect(facingYaw(-0.38, 0.2)).toBeCloseTo(-0.38);
		expect(facingYaw(-0.62, -2, true)).toBeCloseTo(-0.62);
	});

	test("the mercs beside it turn in towards the middle", () => {
		expect(facingYaw(-0.38, -1)).toBeGreaterThan(0);
		expect(facingYaw(-0.38, 1)).toBeLessThan(0);
		expect(facingYaw(-0.38, -0.5)).toBeGreaterThan(0);
		expect(facingYaw(-0.38, 0.5)).toBeLessThan(0);
	});

	test("the outer mercs turn a little more, never past the class's turn", () => {
		expect(facingYaw(-0.38, -2)).toBeGreaterThan(facingYaw(-0.38, -1));
		expect(facingYaw(-0.38, -2)).toBeCloseTo(0.38);
		expect(facingYaw(-0.38, -9)).toBeCloseTo(0.38);
		expect(facingYaw(-0.38, 9)).toBeCloseTo(-0.38);
	});
});

describe("lobbyColumnCap", () => {
	test("before the room is measured, and in a lowish room, it is the old size", () => {
		expect(lobbyColumnCap(0, 1, 220, 230, 420)).toBe(230);
		expect(lobbyColumnCap(600, 1, 220, 230, 420)).toBe(230);
	});

	test("a phone's low room shrinks you so you stand whole, not cut off", () => {
		// A Heavy, a step forward at hero size, is about 1.95 columns tall;
		// 140 px stay free for the plate under him and air over his head.
		for (const height of [360, 420, 500, 560]) {
			const column = lobbyColumnCap(height, 1, 220, 230, 420);
			expect(column).toBeLessThan(230);
			expect(column * 1.95 + 140).toBeLessThanOrEqual(height + 2);
		}
		// ...but never smaller than a usable size.
		expect(lobbyColumnCap(200, 1, 220, 230, 420)).toBe(100);
	});

	test("in one row in a low window you stand whole, under the lights", () => {
		for (const height of [320, 360, 440]) {
			const column = lobbyColumnCap(
				height,
				1,
				220,
				230,
				420,
				ONE_ROW_ROOM_PX,
				ONE_ROW_LEAST_COLUMN
			);
			// The plates' floor and the feet's gap (126), the lights (34).
			expect(column * 1.95 + 126 + 34).toBeLessThanOrEqual(height);
			expect(column).toBeGreaterThanOrEqual(ONE_ROW_LEAST_COLUMN);
		}
		// 320 px: the mercs beside you (a Heavy, 1.37 columns) end under the
		// party's strip, which reaches 82 px down in winter.
		expect(
			lobbyColumnCap(
				320,
				1,
				220,
				230,
				420,
				ONE_ROW_ROOM_PX,
				ONE_ROW_LEAST_COLUMN
			)
		).toBe(80);
	});

	test("with your name over your head, the room keeps more free", () => {
		// 268 px: the floor, the party's strip, your tag and its tail.
		for (const height of [480, 560, 640]) {
			const column = lobbyColumnCap(height, 1, 268, 230, 420, 268);
			expect(column).toBeLessThan(lobbyColumnCap(height, 1, 220, 230, 420));
			expect(column * 1.95 + 268).toBeLessThanOrEqual(height + 2);
		}
	});

	test("a taller room lets a few mercs stand larger, up to the most", () => {
		const laptop = lobbyColumnCap(806, 1, 220, 230, 420);
		const desk = lobbyColumnCap(1000, 1, 220, 230, 420);
		expect(laptop).toBeGreaterThan(230);
		expect(desk).toBeGreaterThan(laptop);
		expect(lobbyColumnCap(2000, 1, 220, 230, 420)).toBe(420);
	});

	test("ranks behind reach higher, so a fuller room stands smaller", () => {
		const one = lobbyColumnCap(1200, 1, 220, 230, 420);
		const three = lobbyColumnCap(1200, 3, 220, 230, 420);
		const four = lobbyColumnCap(1200, 4, 220, 230, 420);
		expect(three).toBeLessThanOrEqual(one);
		expect(four).toBeLessThan(three);
	});
});
