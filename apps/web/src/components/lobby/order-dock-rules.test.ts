import { describe, expect, test } from "bun:test";
import type { PartyQueue } from "@renown/game-data";

import { clockCells, dockTicketTop } from "./order-dock-rules";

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

	test("a starting server and a loading mission keep the queue clock (#106)", () => {
		const starting = dockTicketTop(
			queue({ etaSeconds: 30, stage: "starting" }),
			"Missions",
			JOINED + 84_000
		);
		const preparing = dockTicketTop(
			queue({ stage: "preparing" }),
			"Missions",
			JOINED + 95_000
		);
		expect(starting).toEqual({
			kind: "queue",
			line: {
				clock: "1:24",
				spoken: "Starting a server",
				words: "Starting a server",
			},
		});
		expect(preparing).toEqual({
			kind: "queue",
			line: { clock: "1:35", spoken: "Preparing", words: "Preparing" },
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
