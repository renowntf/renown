import { describe, expect, test } from "bun:test";

import type { NotificationKind, RenownNotification } from "@renown/game-data";

import { lateCopies, withCopies, withoutOldMarks } from "./notification-copies";
import {
	EMPTY_LEDGER,
	isRead,
	mergeNotifications,
	unreadCount,
} from "./notification-view";

// Example data only: made-up notices on a fixed day.
const AT = "2026-11-30T12:00:00.000Z";

function note(
	id: string,
	kind: NotificationKind,
	data: RenownNotification["data"] = {}
): RenownNotification {
	return {
		actions: [],
		body: "",
		createdAt: AT,
		data,
		expiresAt: null,
		icon: null,
		id,
		kind,
		link: null,
		readAt: null,
		title: id,
	};
}

const fromApi = note("n1", "party_invite", {
	inviteId: "inv-1",
	partyId: "p1",
});
const fromSite = note("local:party_invite:p1", "party_invite", {
	partyId: "p1",
});

describe("two copies of one event", () => {
	test("putting the API's notice away puts the site's own away too", () => {
		const ids = withCopies(["n1"], [fromApi, fromSite]);
		expect(ids).toEqual(["n1", "local:party_invite:p1"]);
		const ledger = { ...EMPTY_LEDGER, dismissed: new Set(ids) };
		// The next answer no longer lists it, and the site's own stays away.
		expect(mergeNotifications([], [fromSite], ledger)).toEqual([]);
	});

	test("reading one reads the other", () => {
		const read = new Set(withCopies(["n1"], [fromApi, fromSite]));
		const ledger = { ...EMPTY_LEDGER, read };
		expect(isRead(fromSite, ledger)).toBe(true);
		expect(unreadCount(null, [fromSite], ledger)).toBe(0);
	});

	test("another event still shows", () => {
		const other = note("local:party_invite:p2", "party_invite", {
			partyId: "p2",
		});
		const dismissed = new Set(withCopies(["n1"], [fromApi, fromSite, other]));
		expect(
			mergeNotifications([], [fromSite, other], { ...EMPTY_LEDGER, dismissed })
		).toEqual([other]);
	});

	test("two of the API's notices about one offer are two notices", () => {
		const offer = note("n2", "trade_offer", { offerId: "o1" });
		const answer = note("n3", "trade_accepted", { offerId: "o1" });
		expect(withCopies(["n2"], [offer, answer])).toEqual(["n2"]);
	});

	test("the API's copy that comes later is marked as the site's own was", () => {
		const own = note("local:trade_countered:o1", "trade_countered", {
			offerId: "o1",
		});
		const marked = new Set([own.id]);
		const late = note("n2", "trade_offer", { offerId: "o1" });
		expect(lateCopies([late], [own], marked)).toEqual(["n2"]);
		expect(lateCopies([late], [own], new Set())).toEqual([]);
		// Already marked: nothing to do again.
		expect(lateCopies([late], [own], new Set([own.id, "n2"]))).toEqual([]);
		// Other news about the same offer is not that copy.
		const declined = note("n3", "trade_declined", { offerId: "o1" });
		expect(lateCopies([declined], [own], marked)).toEqual([]);
	});

	test("a new invite to the same party shows again once the first is over", () => {
		const ledger = {
			...EMPTY_LEDGER,
			dismissed: new Set(["n1", "local:party_invite:p1", "local:badge:x"]),
			read: new Set(["local:queue_ready:203.0.113.5:27015"]),
		};
		expect([...withoutOldMarks(ledger, [fromSite]).dismissed]).toEqual([
			"n1",
			"local:party_invite:p1",
			"local:badge:x",
		]);
		const after = withoutOldMarks(ledger, []);
		expect([...after.dismissed]).toEqual(["n1", "local:badge:x"]);
		expect(after.read.size).toBe(0);
	});
});
