import { describe, expect, test } from "bun:test";
import type { PartyQueue } from "@renown/game-data";

import { formatWait, queueStageLines, queueTicketLine } from "./queue-lines";

const JOINED = Date.parse("2026-12-07T08:00:00.000Z");
const AT = new Date(JOINED).toISOString();

const queue = (over: Partial<PartyQueue> = {}): PartyQueue => ({
	entryIds: [],
	etaSeconds: null,
	joinedAt: AT,
	match: null,
	position: 3,
	stage: "searching",
	...over,
});

const match = {
	connectAddress: "203.0.113.5:27015",
	entryId: null,
	expiresAt: new Date(JOINED + 45_000).toISOString(),
	label: "Example server",
	serverId: "example",
};

describe("formatWait", () => {
	test("minutes and seconds under an hour, hours over it", () => {
		expect(formatWait(0)).toBe("0:00");
		expect(formatWait(84.9)).toBe("1:24");
		expect(formatWait(3725)).toBe("1:02:05");
		expect(formatWait(-5)).toBe("0:00");
	});
});

describe("queueStageLines and queueTicketLine share one clock", () => {
	test("searching: the sheet's title and clock are the ticket's", () => {
		const now = JOINED + 84_000;
		const sheet = queueStageLines(queue(), AT, now, null);
		const ticket = queueTicketLine(queue(), now);
		expect(sheet).toEqual({
			clock: "1:24",
			detail: "Place 3 in line",
			held: null,
			title: "Searching",
		});
		expect(ticket.words).toBe(sheet.title);
		expect(ticket.clock).toBe(sheet.clock);
	});

	test("the wait keeps counting while a server starts and loads (#106)", () => {
		const now = JOINED + 95_000;
		for (const stage of ["starting", "preparing"] as const) {
			const waiting = queue({ etaSeconds: 30, stage });
			const sheet = queueStageLines(waiting, AT, now, "Mannworks");
			expect(sheet.clock).toBe("1:35");
			expect(queueTicketLine(waiting, now).clock).toBe(sheet.clock);
		}
	});

	test("ready: TF2's words, and the held line is the ticket's words and clock", () => {
		const ready = queue({ match, position: 0, stage: "ready" });
		const sheet = queueStageLines(ready, AT, JOINED, "Mannworks");
		const ticket = queueTicketLine(ready, JOINED);
		expect(sheet).toEqual({
			clock: null,
			detail: "Mannworks",
			held: "Slots held for 0:45",
			title: "Your match is ready",
		});
		expect(ticket.words).toBe("Slots held");
		expect(sheet.held).toBe(`${ticket.words} for ${ticket.clock}`);
	});

	test("a ready queue with no end time holds no clock", () => {
		const ready = queue({ position: 0, stage: "ready" });
		expect(queueStageLines(ready, AT, JOINED, null).held).toBeNull();
		expect(queueTicketLine(ready, JOINED).clock).toBeNull();
	});
});
