import { describe, expect, test } from "bun:test";

import type { NotificationKind, RenownNotification } from "@renown/game-data";

import {
	carryKeys,
	endPartyInvites,
	inviteCopies,
	joinCopies,
	lateCopies,
	lateMarks,
	missedMarks,
	withCopies,
	withoutOldMarks,
} from "./notification-copies";
import { cardKeysOf, itemsToPop, popKeys } from "./notification-pops";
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

describe("one merc's join, told by the site and by the API", () => {
	const joinedAt = Date.parse(AT);
	const join = (id: string, at: number) => ({
		...note(id, "party_joined", { partyId: "p1", steamId: "example-merc" }),
		createdAt: new Date(at).toISOString(),
	});
	/** The site's own, made when the party poll sees the join. */
	const seen = (at: number) =>
		join(`local:party_joined:p1:example-merc:${at}`, at);
	const own = seen(joinedAt + 3000);
	const api = join("n1", joinedAt);

	/** The cards that pop once these joins popped one before. */
	const pops = (server: RenownNotification[], popped: string[]) => {
		const told = new Set([...popped, ...joinCopies(server, new Set(popped))]);
		return itemsToPop(server, told, EMPTY_LEDGER, joinedAt + 60_000).map(
			(item) => item.id
		);
	};

	test("pops one card, also after a reload", () => {
		expect(pops([api], [])).toEqual(["n1"]);
		expect(pops([api], [own.id])).toEqual([]);
	});

	test("the next join of the same merc pops again", () => {
		const next = join("n2", joinedAt + 50_000);
		expect(pops([next, api], [own.id])).toEqual(["n2"]);
		expect(pops([next, api], [own.id, seen(joinedAt + 53_000).id])).toEqual([]);
	});

	test("another merc's join is another event", () => {
		const other = {
			...api,
			data: { partyId: "p1", steamId: "example-other" },
			id: "n3",
		};
		expect(pops([other], [own.id])).toEqual(["n3"]);
	});

	test("a join that was read or put away stays so in the API's copy", () => {
		const read = { ...EMPTY_LEDGER, read: new Set([own.id]) };
		expect(lateMarks([api], [], [own], read).read).toEqual(["n1"]);
		const away = { ...EMPTY_LEDGER, dismissed: new Set([own.id]) };
		const late = lateMarks([api], [], [own], away);
		expect(late.dismissed).toEqual(["n1"]);
		expect(late.ledger.dismissed.has("n1")).toBe(true);
		// Once is enough: the marks do not change again.
		expect(lateMarks([api], [], [own], late.ledger).ledger).toBe(late.ledger);
	});

	test("the API's copy put away first takes the site's own along", () => {
		const away = { ...EMPTY_LEDGER, dismissed: new Set(["n1"]) };
		const late = lateMarks([api], [], [own], away);
		expect(late.ledger.dismissed.has(own.id)).toBe(true);
		expect(late.dismissed).toEqual([]);
		// Only the join it is about, not one a moment later.
		const next = seen(joinedAt + 40_000);
		const both = lateMarks([api], [], [next, own], late.ledger);
		expect(both.ledger.dismissed.has(next.id)).toBe(false);
	});
});

describe("one event rings once", () => {
	const at = Date.parse(AT);
	const made = (item: RenownNotification, ms: number) => ({
		...item,
		createdAt: new Date(at + ms).toISOString(),
	});
	/** The API's notices that pop once the site popped its `own`. */
	const pops = (own: RenownNotification, server: RenownNotification[]) => {
		const told = new Set(popKeys(own));
		return itemsToPop(
			server,
			new Set([...told, ...inviteCopies(server, told)]),
			EMPTY_LEDGER,
			at + 60_000
		).map((item) => item.id);
	};

	test("the API's copy of an offer, its answer or a live invite", () => {
		const offer = { offerId: "o1" };
		const invite = { inviteId: "t1", tradeId: "t1" };
		for (const [kind, data] of [
			["trade_offer", offer],
			["trade_countered", offer],
			["trade_accepted", offer],
			["trade_declined", offer],
			["trade_invite", invite],
		] as const) {
			const own = note(`local:${kind}:x`, kind, data);
			expect(pops(own, [note("n2", kind, data)])).toEqual([]);
		}
	});

	test("later news about the same offer still pops", () => {
		const own = note("local:trade_offer:o1", "trade_offer", { offerId: "o1" });
		const waits = made(note("n3", "trade_offer", { offerId: "o1" }), 9000);
		const declined = note("n4", "trade_declined", { offerId: "o1" });
		expect(pops(own, [waits, declined])).toEqual(["n4", "n3"]);
	});

	test("a party invite, but not the next one to the same party", () => {
		const own = made(fromSite, 3000);
		expect(pops(own, [fromApi])).toEqual([]);
		const next = made({ ...fromApi, id: "n2" }, 40_000);
		expect(pops(own, [next, fromApi])).toEqual(["n2"]);
		const other = { ...fromApi, data: { partyId: "p2" }, id: "n3" };
		expect(pops(own, [other])).toEqual(["n3"]);
	});

	test("a party invite sent again pops without the API's notice", () => {
		const other = note("n9", "party_invite", { partyId: "p2" });
		const popped = [...popKeys(fromSite), "n1"];
		const store = {
			answer: { items: [fromApi, other], unread: 2 },
			popped,
			states: [fromSite],
		};
		// It still stands: nothing changes, and it does not ring again.
		expect(endPartyInvites(store, [fromSite])).toEqual({
			answer: store.answer,
			popped,
		});
		const { answer, popped: told } = endPartyInvites(store, []);
		expect(answer).toEqual({ items: [other], unread: 1 });
		const again = made(fromSite, 9000);
		const items = mergeNotifications(answer?.items ?? [], [again]);
		expect(items).toContain(again);
		const now = at + 10_000;
		const fresh = itemsToPop([again], new Set(told), EMPTY_LEDGER, now);
		expect(fresh).toEqual([again]);
		// Then the API's notice of it comes, and rings no second time.
		const copy = made({ ...fromApi, id: "n2" }, 8000);
		expect(pops(again, [copy])).toEqual([]);
		// Before the first bell answer there is nothing to take out.
		expect(endPartyInvites({ ...store, answer: null }, []).answer).toBeNull();
	});

	test("the card on screen stays the same card under the API's id", () => {
		const cards = [fromSite.id];
		const keys = cardKeysOf({}, [], cards, [fromSite]);
		const key = keys[fromSite.id];
		expect(key).toBe(`party_invite:p1@${at}`);
		const carried = carryKeys(keys, cards, [fromApi, fromSite], [fromApi]);
		expect(cardKeysOf(carried, ["n1"], ["n1"], [])).toEqual({ n1: key ?? "" });
	});

	test("an offer that was answered is a new card", () => {
		const own = note("local:trade_offer:o1", "trade_offer", { offerId: "o1" });
		const declined = note("n4", "trade_declined", { offerId: "o1" });
		const keys = cardKeysOf({}, [], [own.id], [own]);
		const carried = carryKeys(keys, [own.id], [own, declined], [declined]);
		expect(cardKeysOf(carried, ["n4"], ["n4"], [declined])).toEqual({
			n4: "n4",
		});
	});
});

describe("marks the API did not get", () => {
	const at = Date.parse(AT);
	const listed = (id: string, ms: number, readAt: string | null = null) => ({
		...note(id, "badge"),
		createdAt: new Date(at + ms).toISOString(),
		readAt,
	});

	test("go out again when the answer does not have them", () => {
		const items = [listed("n1", 0), listed("n2", 0), listed("n3", 0, AT)];
		const ledger = {
			...EMPTY_LEDGER,
			dismissed: new Set(["n2", "gone"]),
			read: new Set(["n1", "n2", "n3"]),
		};
		expect(missedMarks({ items, unread: 2 }, ledger)).toEqual({
			allRead: false,
			dismissed: ["n2"],
			read: ["n1"],
		});
		expect(missedMarks({ items, unread: 2 }, EMPTY_LEDGER)).toEqual({
			allRead: false,
			dismissed: [],
			read: [],
		});
	});

	test("a lost Mark all read covers what the answer does not list", () => {
		const ledger = { ...EMPTY_LEDGER, allReadAt: at };
		const old = [listed("n1", -1000), listed("n2", -2000)];
		expect(missedMarks({ items: old, unread: 9 }, ledger).allRead).toBe(true);
		expect(missedMarks({ items: old, unread: 2 }, ledger)).toEqual({
			allRead: false,
			dismissed: [],
			read: ["n1", "n2"],
		});
		// A newer notice stays unread, so only the older ones are sent by id.
		const items = [listed("n3", 1000), ...old];
		expect(missedMarks({ items, unread: 9 }, ledger)).toEqual({
			allRead: false,
			dismissed: [],
			read: ["n1", "n2"],
		});
		// All that is listed came later: the older ones are not known here.
		const later = [listed("n4", 1000, AT)];
		expect(missedMarks({ items: later, unread: 9 }, ledger).allRead).toBe(
			false
		);
	});
});
