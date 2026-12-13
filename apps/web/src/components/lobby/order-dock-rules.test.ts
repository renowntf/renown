import { describe, expect, test } from "bun:test";
import type { PartyQueue } from "@renown/game-data";

import {
	clockCells,
	dockTicketTop,
	SWIPE_CLOSE_PX,
	swipeCloses,
	swipeStartScroll,
	trappedFocus,
} from "./order-dock-rules";

const JOINED = Date.parse("2026-12-07T08:00:00.000Z");

const queue = (over: Partial<PartyQueue> = {}): PartyQueue => ({
	entryIds: [],
	etaSeconds: null,
	joinedAt: new Date(JOINED).toISOString(),
	match: null,
	position: 2,
	stage: "searching",
	...over,
});

/** Example slots held for 45 seconds from JOINED. */
const HELD = {
	connectAddress: "203.0.113.5:27015",
	entryId: null,
	expiresAt: new Date(JOINED + 45_000).toISOString(),
	label: "Example server",
	serverId: "example",
};

const DIGIT = /\d/;

describe("dockTicketTop", () => {
	test("with no queue the ticket names the playlist", () => {
		expect(dockTicketTop(null, "Missions", JOINED)).toEqual({
			kind: "list",
			text: "Missions",
		});
	});

	test("with no queue and no playlist line it shows nothing", () => {
		expect(dockTicketTop(null, null, JOINED)).toBeNull();
	});

	test("a searching queue shows its clock in the playlist's place", () => {
		expect(dockTicketTop(queue(), "Missions", JOINED + 84_000)).toEqual({
			kind: "queue",
			line: { clock: "1:24", spoken: "Searching", words: "Searching" },
		});
	});

	test("the queue shows even where no playlist line was", () => {
		expect(dockTicketTop(queue(), null, JOINED + 5000)?.kind).toBe("queue");
	});

	test("the clock moves on with the page's clock", () => {
		const early = dockTicketTop(queue(), "Missions", JOINED + 84_000);
		const later = dockTicketTop(queue(), "Missions", JOINED + 3_725_000);
		expect(early?.kind === "queue" && early.line.clock).toBe("1:24");
		expect(later?.kind === "queue" && later.line.clock).toBe("1:02:05");
	});

	test("a starting server and a loading mission show the stage alone", () => {
		const starting = dockTicketTop(
			queue({ etaSeconds: 30, stage: "starting" }),
			"Missions",
			JOINED
		);
		const preparing = dockTicketTop(
			queue({ stage: "preparing" }),
			"Missions",
			JOINED
		);
		expect(starting).toEqual({
			kind: "queue",
			line: {
				clock: null,
				spoken: "Starting a server",
				words: "Starting a server",
			},
		});
		expect(preparing).toEqual({
			kind: "queue",
			line: { clock: null, spoken: "Preparing", words: "Preparing" },
		});
	});

	test("a party whose match was found sees how long its slots are held", () => {
		expect(
			dockTicketTop(queue({ match: HELD, stage: "ready" }), "Missions", JOINED)
		).toEqual({
			kind: "queue",
			line: {
				clock: "0:45",
				spoken: "Match ready, slots held",
				words: "Slots held",
			},
		});
		expect(
			dockTicketTop(queue({ stage: "ready" }), "Missions", JOINED)
		).toEqual({
			kind: "queue",
			line: { clock: null, spoken: "Match ready", words: "Match ready" },
		});
	});

	test("the spoken words never hold the clock", () => {
		const stages: PartyQueue["stage"][] = [
			"searching",
			"starting",
			"preparing",
			"ready",
		];
		for (const stage of stages) {
			const top = dockTicketTop(
				queue({ etaSeconds: 30, match: HELD, stage }),
				"Missions",
				JOINED + 84_000
			);
			expect(top?.kind === "queue" && DIGIT.test(top.line.spoken)).toBe(false);
		}
	});
});

describe("clockCells", () => {
	test("digits stand in cells, the colon does not", () => {
		expect(clockCells("1:24").map((cell) => cell.digit)).toEqual([
			true,
			false,
			true,
			true,
		]);
	});

	test("a cell keeps its key when the clock grows a place", () => {
		const short = clockCells("9:59");
		const long = clockCells("10:00");
		expect(short.at(-1)?.place).toBe(1);
		expect(long.at(-1)?.place).toBe(1);
		expect(long.map((cell) => cell.char).join("")).toBe("10:00");
	});
});

const swipe = (over: Partial<Parameters<typeof swipeCloses>[0]> = {}) => ({
	dx: 0,
	dy: SWIPE_CLOSE_PX,
	startScrollTop: 0,
	...over,
});

describe("swipeCloses", () => {
	test("a quick swipe down from the top of the sheet closes it", () => {
		expect(swipeCloses(swipe())).toBe(true);
		expect(swipeCloses(swipe({ dx: 40, dy: 180 }))).toBe(true);
	});

	test("a short pull does not", () => {
		expect(swipeCloses(swipe({ dy: SWIPE_CLOSE_PX - 1 }))).toBe(false);
	});

	test("a swipe up does not", () => {
		expect(swipeCloses(swipe({ dy: -200 }))).toBe(false);
	});

	test("a mostly sideways swipe does not", () => {
		expect(swipeCloses(swipe({ dx: 120, dy: 100 }))).toBe(false);
	});

	test("a swipe that starts in a scrolled sheet only scrolls it", () => {
		expect(swipeCloses(swipe({ dy: 200, startScrollTop: 40 }))).toBe(false);
	});

	test("a slow pull closes it too, as a bottom sheet does", () => {
		expect(swipeCloses(swipe({ dy: 120 }))).toBe(true);
	});
});

describe("swipeStartScroll", () => {
	test("a pull on the bar closes the sheet however far its text scrolled", () => {
		const startScrollTop = swipeStartScroll(42, false);
		expect(startScrollTop).toBe(0);
		expect(swipeCloses(swipe({ dy: 150, startScrollTop }))).toBe(true);
	});

	test("a swipe in the scrolled text keeps the text's offset", () => {
		const startScrollTop = swipeStartScroll(42, true);
		expect(startScrollTop).toBe(42);
		expect(swipeCloses(swipe({ dy: 150, startScrollTop }))).toBe(false);
	});
});

describe("trappedFocus", () => {
	test("Tab past the last control wraps to the first", () => {
		expect(trappedFocus(4, 3, false)).toBe(0);
	});

	test("Shift+Tab before the first wraps to the last", () => {
		expect(trappedFocus(4, 0, true)).toBe(3);
	});

	test("inside the list the browser moves focus as usual", () => {
		expect(trappedFocus(4, 1, false)).toBeNull();
		expect(trappedFocus(4, 2, true)).toBeNull();
	});

	test("focus on the sheet itself goes to the first or last control", () => {
		expect(trappedFocus(4, -1, false)).toBe(0);
		expect(trappedFocus(4, -1, true)).toBe(3);
	});

	test("a sheet with no controls leaves Tab alone", () => {
		expect(trappedFocus(0, -1, false)).toBeNull();
	});
});
