import { describe, expect, test } from "bun:test";

import type { NotificationKind, RenownNotification } from "@renown/game-data";

import { itemsToPop, popKeys } from "./notification-pops";
import {
	carryCards,
	EMPTY_LEDGER,
	categoryCounts,
	endedInviteNotices,
	eventKeys,
	filterByCategory,
	frontCard,
	fuseTime,
	isRead,
	keepFirstSeen,
	liveCards,
	mergeNotifications,
	type NotificationLedger,
	notificationSound,
	POP_FRESH_MS,
	REMEMBERED_MAX,
	remember,
	safeLink,
	staleReady,
	timeAgo,
	unreadCount,
	withoutNews,
} from "./notification-view";

// Example data only: made-up notices on a fixed day.
const NOW = Date.parse("2026-11-30T12:00:00.000Z");
const ago = (ms: number) => new Date(NOW - ms).toISOString();

function note(
	id: string,
	kind: NotificationKind,
	fields: Partial<RenownNotification> = {}
): RenownNotification {
	return {
		actions: [],
		body: "",
		createdAt: ago(60_000),
		data: {},
		expiresAt: null,
		icon: null,
		id,
		kind,
		link: null,
		readAt: null,
		title: id,
		...fields,
	};
}

function ledger(fields: Partial<NotificationLedger> = {}): NotificationLedger {
	return { ...EMPTY_LEDGER, ...fields };
}

describe("dedupe", () => {
	test("the API's notice replaces the site's own for the same offer", () => {
		const server = note("n1", "trade_offer", { data: { offerId: "offer-12" } });
		const local = note("local:trade_offer:offer-12", "trade_offer", {
			data: { offerId: "offer-12" },
		});
		const other = note("local:trade_offer:offer-13", "trade_offer", {
			data: { offerId: "offer-13" },
		});
		expect(
			mergeNotifications([server], [local, other]).map((item) => item.id)
		).toEqual(["n1", "local:trade_offer:offer-13"]);
	});

	test("a counter offer and an offer about the same id are one event", () => {
		const server = note("n1", "trade_countered", { data: { offerId: "o1" } });
		const local = note("local:trade_offer:o1", "trade_offer", {
			data: { offerId: "o1" },
		});
		expect(mergeNotifications([server], [local])).toHaveLength(1);
	});

	test("party invites match by party id, live trade invites by invite id", () => {
		const local = [
			note("local:party_invite:p1", "party_invite", {
				data: { partyId: "p1" },
			}),
			note("local:trade_invite:t1", "trade_invite", {
				data: { inviteId: "t1" },
			}),
		];
		const server = [
			note("s1", "party_invite", {
				data: { inviteId: "inv-9", partyId: "p1" },
			}),
			note("s2", "trade_invite", { data: { inviteId: "t1" } }),
		];
		expect(
			mergeNotifications(server, local)
				.map((item) => item.id)
				.sort()
		).toEqual(["s1", "s2"]);
	});

	test("an invite to a live trade goes once it is over, and only that one", () => {
		const server = [
			note("s1", "trade_invite", { data: { inviteId: "t1" } }),
			note("s2", "trade_invite", { data: { inviteId: "t2" } }),
			note("s3", "party_invite", { data: { inviteId: "t1" } }),
			note("local:trade_invite:t1", "trade_invite", {
				data: { inviteId: "t1" },
			}),
		];
		expect(endedInviteNotices(server, ["t1"], EMPTY_LEDGER)).toEqual([
			"s1",
			"local:trade_invite:t1",
		]);
		expect(endedInviteNotices(server, [], EMPTY_LEDGER)).toEqual([]);
		const away = ledger({ dismissed: new Set(["s1"]) });
		expect(endedInviteNotices(server, ["t1"], away)).toEqual([
			"local:trade_invite:t1",
		]);
	});

	test("a party invite id does not swallow a trade invite with the same text", () => {
		const local = note("local:trade_invite:x", "trade_invite", {
			data: { inviteId: "x" },
		});
		const server = note("s1", "party_invite", { data: { inviteId: "x" } });
		expect(mergeNotifications([server], [local])).toHaveLength(2);
	});

	test("any ready match from the API replaces the site's own", () => {
		expect(eventKeys(note("q", "queue_ready"))).toEqual(["queue_ready"]);
		const merged = mergeNotifications(
			[note("s1", "queue_ready", { data: { matchId: "server-9" } })],
			[
				note("local:queue_ready:1.2.3.4", "queue_ready", {
					data: { matchId: "other" },
				}),
			]
		);
		expect(merged.map((item) => item.id)).toEqual(["s1"]);
	});

	test("joins are about one merc in one party", () => {
		const a = note("local:a", "party_joined", {
			data: { partyId: "p", steamId: "1" },
		});
		const b = note("local:b", "party_joined", {
			data: { partyId: "p", steamId: "2" },
		});
		const server = note("s", "party_joined", {
			data: { partyId: "p", steamId: "1" },
		});
		expect(mergeNotifications([server], [a, b]).map((item) => item.id)).toEqual(
			["s", "local:b"]
		);
	});

	test("dismissed notices leave the list, newest first", () => {
		const items = [
			note("old", "badge", { createdAt: ago(5 * 60_000) }),
			note("new", "honor", { createdAt: ago(60_000) }),
			note("gone", "level_up", { createdAt: ago(30_000) }),
		];
		const merged = mergeNotifications(
			items,
			[],
			ledger({ dismissed: new Set(["gone"]) })
		);
		expect(merged.map((item) => item.id)).toEqual(["new", "old"]);
	});

	test("a local notice made again keeps the time it was first seen", () => {
		const first = note("local:x", "party_invite", { createdAt: ago(90_000) });
		const again = note("local:x", "party_invite", { createdAt: ago(0) });
		const fresh = note("local:y", "party_invite", { createdAt: ago(0) });
		const kept = keepFirstSeen([first], [again, fresh]);
		expect(kept[0]?.createdAt).toBe(first.createdAt);
		expect(kept[1]).toBe(fresh);
	});
});

describe("which notices pop a card", () => {
	const items = [
		note("fresh", "item_received", { createdAt: ago(60_000) }),
		note("stale", "item_received", { createdAt: ago(POP_FRESH_MS + 1000) }),
		note("old-invite", "party_invite", { createdAt: ago(2 * POP_FRESH_MS) }),
		note("lapsed-invite", "party_invite", { expiresAt: ago(1000) }),
		note("read", "badge", { readAt: ago(0) }),
		note("popped", "honor"),
		note("dismissed", "achievement"),
		note("older-fresh", "trade_offer", { createdAt: ago(120_000) }),
	];
	const popped = itemsToPop(
		items,
		new Set(["popped"]),
		ledger({ dismissed: new Set(["dismissed"]) }),
		NOW
	).map((item) => item.id);

	test("new, unread, not popped before, oldest first", () => {
		expect(popped).toEqual(["old-invite", "older-fresh", "fresh"]);
	});

	test("an old sticky invite still pops; an old item does not", () => {
		expect(popped).toContain("old-invite");
		expect(popped).not.toContain("stale");
	});

	test("expired, read, dismissed and already popped do not", () => {
		for (const id of ["lapsed-invite", "read", "dismissed", "popped"]) {
			expect(popped).not.toContain(id);
		}
	});

	test("read on this device counts, by id or by Mark all read", () => {
		const item = note("x", "badge", { createdAt: ago(1000) });
		expect(
			itemsToPop([item], new Set(), ledger({ read: new Set(["x"]) }), NOW)
		).toEqual([]);
		expect(
			itemsToPop([item], new Set(), ledger({ allReadAt: NOW }), NOW)
		).toEqual([]);
	});

	test("the card queue drops what is gone", () => {
		const live = [
			note("a", "badge"),
			note("b", "honor"),
			note("c", "party_invite", { expiresAt: ago(1) }),
		];
		const cards = liveCards(
			["missing", "b", "a", "c"],
			live,
			ledger({ dismissed: new Set(["a"]) }),
			NOW
		);
		expect(cards.map((item) => item.id)).toEqual(["b"]);
	});
});

describe("one notice at a time", () => {
	const invite = note("invite", "party_invite");
	const offer = note("offer", "trade_offer");
	const older = note("older", "badge");
	const newer = note("newer", "level_up");
	const ready = note("ready", "queue_ready");

	test("a ready match goes before everything, a running clock too", () => {
		const front = frontCard([invite, older, ready], "clock");
		expect(front.item?.id).toBe("ready");
		expect(front.waiting).toBe(2);
	});

	test("the next match's clock goes before an invite, its offer after", () => {
		expect(frontCard([invite], "clock")).toEqual({ item: null, waiting: 1 });
		expect(frontCard([invite], "offer")).toEqual({ item: invite, waiting: 0 });
	});

	test("news waits for the next match's offer, then the newest shows", () => {
		expect(frontCard([older, newer], "offer").item).toBeNull();
		expect(frontCard([older, newer], null)).toEqual({
			item: newer,
			waiting: 1,
		});
		expect(frontCard([], null)).toEqual({ item: null, waiting: 0 });
	});

	test("putting the news away keeps what needs an answer", () => {
		expect(
			withoutNews(["older", "invite", "newer"], [older, newer, invite, offer])
		).toEqual(["invite"]);
	});
});

describe("unread counting", () => {
	const answer = {
		items: [
			note("s1", "badge"),
			note("s2", "honor"),
			note("s3", "level_up", { readAt: ago(0) }),
		],
		serverTime: ago(0),
		// More unread than listed: the API counts everything it keeps.
		unread: 5,
	};

	test("the API's count, plus the site's own unread", () => {
		const local = [
			note("local:a", "trade_offer"),
			note("local:b", "party_invite", { readAt: ago(0) }),
		];
		expect(unreadCount(answer, local, EMPTY_LEDGER)).toBe(6);
	});

	test("what was read or dismissed here comes off at once", () => {
		const here = ledger({
			dismissed: new Set(["s2"]),
			read: new Set(["s1", "s3"]),
		});
		expect(unreadCount(answer, [], here)).toBe(3);
	});

	test("Mark all read leaves only what came after", () => {
		const later = note("local:new", "trade_offer", {
			createdAt: new Date(NOW + 5000).toISOString(),
		});
		expect(
			unreadCount(answer, [later], ledger({ allReadAt: NOW + 1000 }))
		).toBe(1);
	});

	test("a local notice the API also sent is counted once", () => {
		const server = {
			items: [note("s", "trade_offer", { data: { offerId: "o" } })],
			serverTime: ago(0),
			unread: 1,
		};
		const local = [note("local:o", "trade_offer", { data: { offerId: "o" } })];
		expect(unreadCount(server, local, EMPTY_LEDGER)).toBe(1);
	});

	test("no answer: only the site's own", () => {
		expect(
			unreadCount(null, [note("local:a", "trade_invite")], EMPTY_LEDGER)
		).toBe(1);
		expect(isRead(note("x", "badge"), EMPTY_LEDGER)).toBe(false);
	});
});

describe("filters", () => {
	const items = [
		note("a", "trade_offer"),
		note("b", "trade_declined"),
		note("c", "party_invite"),
		note("d", "item_received"),
		note("e", "announcement"),
	];

	test("by category", () => {
		expect(filterByCategory(items, "trades").map((item) => item.id)).toEqual([
			"a",
			"b",
		]);
		expect(
			filterByCategory(items, "announcements").map((item) => item.id)
		).toEqual(["e"]);
		expect(filterByCategory(items, "all")).toHaveLength(5);
		expect(filterByCategory(items, "community")).toEqual([]);
	});

	test("counts per category, only those with any", () => {
		expect(categoryCounts(items)).toEqual({
			announcements: 1,
			items: 1,
			party: 1,
			trades: 2,
		});
	});
});

describe("small helpers", () => {
	test("remember keeps the newest ids without repeats", () => {
		expect(remember(["a", "b"], ["b", "c"])).toEqual(["a", "b", "c"]);
		const many = Array.from(
			{ length: REMEMBERED_MAX + 5 },
			(_, index) => `id-${index}`
		);
		const kept = remember([], many);
		expect(kept).toHaveLength(REMEMBERED_MAX);
		expect(kept.at(-1)).toBe(`id-${REMEMBERED_MAX + 4}`);
	});

	test("only site paths and https links are followed", () => {
		expect(safeLink("/items#trade")).toBe("/items#trade");
		expect(safeLink("https://renown.tf/play")).toBe("https://renown.tf/play");
		expect(safeLink("//evil.example")).toBeNull();
		expect(safeLink("javascript:alert(1)")).toBeNull();
		expect(safeLink(null)).toBeNull();
	});

	test("time ago", () => {
		expect(timeAgo(ago(10_000), NOW)).toBe("just now");
		expect(timeAgo(ago(5 * 60_000), NOW)).toBe("5 min ago");
		expect(timeAgo(ago(3 * 3_600_000), NOW)).toBe("3 h ago");
		expect(timeAgo(ago(26 * 3_600_000), NOW)).toBe("1 day ago");
	});

	test("a long wait reads as a clock, the last minute as seconds", () => {
		expect([600, 577, 61, 60, 59, 0].map(fuseTime)).toEqual([
			"10:00",
			"9:37",
			"1:01",
			"1:00",
			"59s",
			"0s",
		]);
	});

	test("sounds come from the kind", () => {
		expect(notificationSound("item_received")).toBe("item-pick");
		expect(notificationSound("achievement")).toBe("medal");
		expect(notificationSound("level_up")).toBe("level-up");
		expect(notificationSound("queue_ready")).toBe("join");
		expect(notificationSound("trade_offer")).toBe("notify");
	});
});

describe("a ready match", () => {
	const ends = new Date(NOW + 4 * 60_000).toISOString();
	const fromSite = note("local:queue_ready:203.0.113.5:27015", "queue_ready", {
		data: { matchId: "teufort-01" },
		expiresAt: ends,
	});
	const fromApi = note("s-ready", "queue_ready", {
		data: { matchId: `teufort-01.${Date.parse(ends)}` },
		expiresAt: ends,
	});

	test("the API's copy does not pop the card again after Later", () => {
		const popped = new Set(popKeys(fromSite));
		expect(itemsToPop([fromApi], popped, EMPTY_LEDGER, NOW)).toEqual([]);
		const next = note("s-next", "queue_ready", {
			expiresAt: new Date(NOW + 5 * 60_000).toISOString(),
		});
		expect(itemsToPop([next], popped, EMPTY_LEDGER, NOW)).toEqual([next]);
	});

	test("once the queue says it is over, the API's copy goes", () => {
		expect([...staleReady([fromApi], [], true)]).toEqual(["s-ready"]);
		expect(mergeNotifications([fromApi], [], EMPTY_LEDGER, true)).toEqual([]);
		const answer = { items: [fromApi], serverTime: ago(0), unread: 1 };
		expect(unreadCount(answer, [], EMPTY_LEDGER, true)).toBe(0);
	});

	test("while the queue holds it, or is not known, the API's copy stays", () => {
		expect(staleReady([fromApi], [fromSite], true).size).toBe(0);
		expect(
			mergeNotifications([fromApi], [fromSite], EMPTY_LEDGER, true).map(
				(item) => item.id
			)
		).toEqual(["s-ready"]);
		expect(staleReady([fromApi], [], false).size).toBe(0);
	});

	test("a card the API's copy replaced stays, under the new id", () => {
		const other = note("b", "badge");
		expect(
			carryCards(
				[fromSite.id, "b", "s-ready"],
				[fromApi, fromSite, other],
				[fromApi, other]
			)
		).toEqual(["s-ready", "b"]);
		expect(carryCards(["gone"], [], [other])).toEqual(["gone"]);
	});
});
