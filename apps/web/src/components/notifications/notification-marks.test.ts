import { describe, expect, test } from "bun:test";
import type { NotificationKind, RenownNotification } from "@renown/game-data";

import { withoutOldMarks } from "./notification-copies";
import { NO_MARKS, readMarks, writeMarks } from "./notification-marks";
import { itemsToPop } from "./notification-pops";
import {
	EMPTY_LEDGER,
	isRead,
	LOCAL_ID_PREFIX,
	markedAllRead,
	unreadCount,
} from "./notification-view";

const MARKS = {
	ledger: {
		allReadAt: 1_700_000_000_000,
		dismissed: new Set(["put-away"]),
		read: new Set(["seen"]),
	},
	popped: ["shown"],
};

test("a merc's marks come back to the same merc", () => {
	expect(readMarks(writeMarks(MARKS, "one"), "one")).toEqual(MARKS);
});

test("the next merc in the same browser starts with none", () => {
	expect(readMarks(writeMarks(MARKS, "one"), "two")).toEqual(NO_MARKS);
});

test("marks from before they named an owner still count", () => {
	const old = JSON.stringify({
		allReadAt: null,
		dismissed: [],
		popped: ["shown"],
		read: ["seen", 3],
	});
	expect(readMarks(old, "one")).toEqual({
		ledger: { allReadAt: null, dismissed: new Set(), read: new Set(["seen"]) },
		popped: ["shown"],
	});
});

test("Mark all read by a fast device clock is forgotten", () => {
	const old = JSON.stringify({
		allReadAt: 4_000_000_000_000,
		dismissed: [],
		owner: "one",
		popped: [],
		read: [],
	});
	expect(readMarks(old, "one").ledger.allReadAt).toBeNull();
});

test("a broken value is no marks", () => {
	expect(readMarks("{", "one")).toEqual(NO_MARKS);
	expect(readMarks(null, "one")).toEqual(NO_MARKS);
});

describe("Mark all read on a device whose clock is five minutes fast", () => {
	const API_NOW = Date.parse("2026-11-30T12:00:00.000Z");
	const DEVICE_NOW = API_NOW + 5 * 60_000;

	const note = (
		id: string,
		kind: NotificationKind,
		at: number,
		expiresAt: string | null = null
	): RenownNotification => ({
		actions: [],
		body: "",
		createdAt: new Date(at).toISOString(),
		data: {},
		expiresAt,
		icon: null,
		id,
		kind,
		link: null,
		readAt: null,
		title: id,
	});
	const ready = (ends: number) =>
		note(
			`${LOCAL_ID_PREFIX}queue_ready:203.0.113.5:27015`,
			"queue_ready",
			DEVICE_NOW,
			new Date(ends).toISOString()
		);

	const old = note("old", "badge", API_NOW - 1000);
	const own = note(
		`${LOCAL_ID_PREFIX}trade_offer:o`,
		"trade_offer",
		DEVICE_NOW
	);
	const match = ready(DEVICE_NOW + 60_000);
	const serverTime = new Date(API_NOW).toISOString();
	const marks = markedAllRead(EMPTY_LEDGER, { serverTime }, [old, own, match]);

	test("everything there is read, the site's own notices too", () => {
		for (const item of [old, own, match]) {
			expect(isRead(item, marks)).toBe(true);
		}
		const answer = { items: [old], serverTime, unread: 1 };
		expect(unreadCount(answer, [own], marks)).toBe(0);
	});

	test("the API's next notice is unread, counted and pops", () => {
		const next = note("next", "badge", API_NOW + 60_000);
		const answer = {
			items: [next, { ...old, readAt: serverTime }],
			serverTime: new Date(API_NOW + 61_000).toISOString(),
			unread: 1,
		};
		expect(isRead(next, marks)).toBe(false);
		expect(unreadCount(answer, [], marks)).toBe(1);
		expect(itemsToPop([next], new Set(), marks, DEVICE_NOW + 61_000)).toEqual([
			next,
		]);
	});

	test("the next ready match on the same server still pops", () => {
		const after = withoutOldMarks(marks, []);
		const next = ready(DEVICE_NOW + 600_000);
		expect(itemsToPop([next], new Set(), after, DEVICE_NOW)).toEqual([next]);
	});

	test("without an answer the site's own are read all the same", () => {
		const alone = markedAllRead(EMPTY_LEDGER, null, [own]);
		expect(alone.allReadAt).toBeNull();
		expect(isRead(own, alone)).toBe(true);
	});
});
