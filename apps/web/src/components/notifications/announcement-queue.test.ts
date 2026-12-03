import { describe, expect, test } from "bun:test";

import type { AnnouncementSeverity } from "@renown/game-data";

import {
	afterClosing,
	announcementQueue,
	nextInQueue,
	queuePlace,
} from "./announcement-queue";

// Example data only: made-up notices.
const strip = (id: string, severity: AnnouncementSeverity) => ({
	id,
	severity,
});

const NEWS = strip("news", "info");
const EVENT = strip("event", "event");
const WARNING = strip("warning", "warning");
const DOWN = strip("down", "maintenance");

describe("announcementQueue", () => {
	test("puts the most pressing kind first", () => {
		expect(announcementQueue([NEWS, EVENT, WARNING, DOWN])).toEqual([
			DOWN,
			WARNING,
			EVENT,
			NEWS,
		]);
	});

	test("keeps the order of two of one kind", () => {
		const second = strip("news-2", "info");
		expect(announcementQueue([NEWS, DOWN, second])).toEqual([
			DOWN,
			NEWS,
			second,
		]);
	});

	test("leaves the list it was given as it was", () => {
		const given = [NEWS, DOWN];
		announcementQueue(given);
		expect(given).toEqual([NEWS, DOWN]);
	});
});

describe("queuePlace", () => {
	const queue = [DOWN, EVENT, NEWS];

	test("is the front until the player steps", () => {
		expect(queuePlace(queue, null)).toBe(0);
	});

	test("is the strip the player stepped to", () => {
		expect(queuePlace(queue, "news")).toBe(2);
	});

	test("goes back to the front when that strip has gone", () => {
		expect(queuePlace(queue, "taken-down")).toBe(0);
		expect(queuePlace([], "news")).toBe(0);
	});
});

describe("nextInQueue", () => {
	const queue = [DOWN, EVENT, NEWS];

	test("steps to the strip after", () => {
		expect(nextInQueue(queue, 0)).toBe("event");
		expect(nextInQueue(queue, 1)).toBe("news");
	});

	test("goes round to the front after the last, holding nothing", () => {
		expect(nextInQueue(queue, 2)).toBeNull();
		expect(nextInQueue([DOWN], 0)).toBeNull();
	});
});

describe("afterClosing", () => {
	const queue = [DOWN, EVENT, NEWS];

	test("shows the strip after the closed one", () => {
		expect(afterClosing(queue, 1)).toBe("news");
	});

	test("holds nothing when the front or the last is closed", () => {
		expect(afterClosing(queue, 0)).toBeNull();
		expect(afterClosing(queue, 2)).toBeNull();
	});
});
