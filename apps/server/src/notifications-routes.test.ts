import { describe, expect, test } from "bun:test";
import {
	ANNOUNCEMENT_LIVE_MAX,
	type Announcement,
	type AnnouncementDraft,
	NOTIFICATION_STORE_MAX,
} from "@renown/game-data";
import {
	ada,
	admin,
	advance,
	bell,
	ben,
	database,
	notify,
	now,
	request,
	send,
	setNotificationsDown,
	signIn,
	sync,
	syncToken,
	useNotificationRoutes,
} from "./notifications-routes-harness";

useNotificationRoutes();

const MINUTE = 60_000;

function draft(fields: Partial<AnnouncementDraft> = {}): AnnouncementDraft {
	return {
		audience: "everyone",
		body: "The Mann Co. servers rest for an hour tonight.",
		endsAt: null,
		link: null,
		severity: "maintenance",
		startsAt: null,
		title: "Maintenance tonight",
		...fields,
	};
}

async function announce(
	fields: Partial<AnnouncementDraft> = {}
): Promise<Announcement> {
	signIn(admin, "admin");
	const made = await send(
		"POST",
		"/api/renown/admin/announcements",
		draft(fields)
	);
	expect(made.status).toBe(201);
	return made.data.announcement as Announcement;
}

/** An admin's Save over the version of the announcement they were shown. */
function save(seen: unknown, changes: Partial<AnnouncementDraft>) {
	const { id, updatedAt } = seen as { id: string; updatedAt?: string };
	return send("PATCH", `/api/renown/admin/announcements/${id}`, {
		...changes,
		updatedAt,
	});
}

async function heartbeat(): Promise<Record<string, unknown>> {
	const response = await request("/api/renown/server-heartbeat", {
		body: JSON.stringify({
			connectAddress: null,
			label: "Example Missions",
			map: "mvm_decoy",
			maxPlayers: 6,
			missionId: "",
			mode: "rift",
			players: 0,
			sequence: Math.floor(now().getTime() / 1000),
			serverId: "teufort-01",
			status: "quiet",
			syncedAt: now().toISOString(),
		}),
		headers: {
			authorization: `Bearer ${syncToken}`,
			"content-type": "application/json",
		},
		method: "POST",
	});
	expect(response.status).toBe(202);
	return (await response.json()) as Record<string, unknown>;
}

describe("A merc's notifications", () => {
	test("a merc who is signed out gets 401 and touches nothing", async () => {
		expect((await request("/api/renown/notifications")).status).toBe(401);
		expect(
			(await send("POST", "/api/renown/notifications/read", { all: true }))
				.status
		).toBe(401);
		expect(
			(await send("POST", "/api/renown/notifications/dismiss", { ids: ["x"] }))
				.status
		).toBe(401);
	});

	test("lists the merc's own, newest first, with the kind's heading and buttons", async () => {
		expect(
			await notify(ada.steamId, {
				body: "New item acquired: Example Hat",
				kind: "item_received",
			})
		).toBe(true);
		advance(MINUTE);
		await notify(ada.steamId, {
			body: "Example Gray invited you to their party.",
			data: { partyId: "p-1" },
			kind: "party_invite",
		});
		await notify(ben.steamId, { body: "Not for Saxton", kind: "badge" });
		signIn(ada);
		const answer = await bell();
		expect(answer.unread).toBe(2);
		expect(answer.items.map((item) => item.kind)).toEqual([
			"party_invite",
			"item_received",
		]);
		expect(answer.items[0]).toMatchObject({
			actions: [
				{ id: "accept", label: "Accept" },
				{ id: "decline", label: "Decline" },
			],
			data: { partyId: "p-1" },
			readAt: null,
			title: "Party invite",
		});
		expect(answer.items[1]?.title).toBe("New item acquired!");
		expect(answer.serverTime).toBe(now().toISOString());
		expect(answer.announcements).toEqual([]);
	});

	test("a merc without a Steam ID gets an empty list, not an error", async () => {
		signIn({ id: "email-only", name: "Example Email Merc" });
		expect(await bell()).toMatchObject({ items: [], unread: 0 });
	});

	test("read by id, then all; since lists only newer ones but counts every unread", async () => {
		await notify(ada.steamId, { body: "One", kind: "badge" });
		advance(MINUTE);
		const since = now().toISOString();
		advance(MINUTE);
		await notify(ada.steamId, { body: "Two", kind: "badge" });
		signIn(ada);
		const newer = await bell(`?since=${encodeURIComponent(since)}`);
		expect(newer.items.map((item) => item.body)).toEqual(["Two"]);
		expect(newer.unread).toBe(2);

		const firstId = (await bell()).items[1]?.id ?? "";
		const read = await send("POST", "/api/renown/notifications/read", {
			ids: [firstId],
		});
		expect(read.status).toBe(200);
		expect(read.data.unread).toBe(1);
		const all = await send("POST", "/api/renown/notifications/read", {
			all: true,
		});
		expect(all.data.unread).toBe(0);
		expect((await bell()).items.every((item) => item.readAt !== null)).toBe(
			true
		);
	});

	test("dismiss takes it off the list; only the merc's own can be touched", async () => {
		await notify(ada.steamId, { body: "Ada's", kind: "badge" });
		signIn(ada);
		const id = (await bell()).items[0]?.id ?? "";
		signIn(ben);
		await send("POST", "/api/renown/notifications/read", { ids: [id] });
		await send("POST", "/api/renown/notifications/dismiss", { ids: [id] });
		signIn(ada);
		expect((await bell()).unread).toBe(1);
		const gone = await send("POST", "/api/renown/notifications/dismiss", {
			ids: [id],
		});
		expect(gone.data.items).toEqual([]);
		expect(gone.data.unread).toBe(0);
		expect(database.documents("renown_notifications")).toHaveLength(1);
		const bad = await send("POST", "/api/renown/notifications/read", {
			ids: "all",
		});
		expect(bad.status).toBe(400);
	});

	test("the same event never notifies twice", async () => {
		const event = {
			body: "Tank Buster: Bronze coin struck.",
			dedupeKey: "achievement:tank-buster:0",
			kind: "achievement",
		} as const;
		expect(await notify(ada.steamId, event)).toBe(true);
		expect(await notify(ada.steamId, event)).toBe(false);
		expect(await notify(ben.steamId, event)).toBe(true);
		expect(database.documents("renown_notifications")).toHaveLength(2);
	});

	test("notify never throws, and skips what it cannot use", async () => {
		setNotificationsDown(true);
		expect(await notify(ada.steamId, { body: "Lost", kind: "badge" })).toBe(
			false
		);
		setNotificationsDown(false);
		expect(
			await notify("not-a-steam-id", { body: "Nobody", kind: "badge" })
		).toBe(false);
		expect(
			await notify(ada.steamId, { body: "Odd", kind: "nonsense" as never })
		).toBe(false);
		expect(
			await notify(ada.steamId, {
				body: "Old",
				expiresAt: new Date(0),
				kind: "party_invite",
			})
		).toBe(false);
		expect(
			await notify(ada.steamId, {
				body: "x",
				kind: "badge",
				link: "javascript:alert(1)",
			})
		).toBe(true);
		expect(database.documents("renown_notifications")[0]?.link).toBeNull();
	});

	test("an expired card is not listed or counted; the oldest go past the most kept", async () => {
		await notify(ada.steamId, {
			body: "Invite",
			expiresAt: new Date(now().getTime() + MINUTE),
			kind: "party_invite",
		});
		advance(2 * MINUTE);
		signIn(ada);
		expect(await bell()).toMatchObject({ items: [], unread: 0 });
		database.seed(
			"renown_notifications",
			Array.from({ length: NOTIFICATION_STORE_MAX }, (_, index) => ({
				_id: `n_seed_${index}`,
				actions: [],
				body: `Old ${index}`,
				createdAt: new Date(now().getTime() - (index + 1) * MINUTE),
				data: {},
				dismissedAt: null,
				kind: "badge",
				readAt: null,
				steamId: ada.steamId,
				title: "New badge!",
				visibleUntil: new Date(now().getTime() + 86_400_000),
			}))
		);
		await notify(ada.steamId, { body: "Newest", kind: "badge" });
		const kept = database.documents("renown_notifications");
		expect(kept).toHaveLength(NOTIFICATION_STORE_MAX);
		expect(
			kept.some((doc) => doc._id === `n_seed_${NOTIFICATION_STORE_MAX - 1}`)
		).toBe(false);
		expect((await bell()).items[0]?.body).toBe("Newest");
	});
});

describe("Announcements", () => {
	test("only an admin writes them; the draft is checked; the name is shown, never a Steam ID", async () => {
		signIn(ada);
		expect(
			(await send("POST", "/api/renown/admin/announcements", draft())).status
		).toBe(403);
		expect((await request("/api/renown/admin/announcements")).status).toBe(403);
		signIn(admin, "admin");
		const badLink = await send(
			"POST",
			"/api/renown/admin/announcements",
			draft({ link: "ftp://x" })
		);
		expect(badLink).toEqual({
			data: { error: "Links start with / or https://." },
			status: 400,
		});
		const backwards = await send(
			"POST",
			"/api/renown/admin/announcements",
			draft({
				endsAt: "2026-11-20T10:00:00.000Z",
				startsAt: "2026-11-20T11:00:00.000Z",
			})
		);
		expect(backwards.data.error).toBe("It must end after it starts.");
		const made = await announce();
		expect(made).toMatchObject({
			createdBy: "Example Admin",
			endsAt: null,
			startsAt: now().toISOString(),
		});
		signIn({ id: admin.id, name: admin.steamId }, "admin");
		const anonymous = await send(
			"POST",
			"/api/renown/admin/announcements",
			draft({ title: "Second" })
		);
		expect((anonymous.data.announcement as Announcement).createdBy).toBe(
			"Admin"
		);
	});

	test("live window and audience decide where one shows", async () => {
		await announce({ audience: "site", title: "Site only" });
		await announce({ audience: "game", title: "Game only" });
		await announce({
			startsAt: new Date(now().getTime() + 60 * MINUTE).toISOString(),
			title: "Later",
		});
		await announce({
			endsAt: new Date(now().getTime() + 5 * MINUTE).toISOString(),
			startsAt: new Date(now().getTime() - MINUTE).toISOString(),
			title: "Short",
		});
		signIn(ada);
		const site = await bell();
		expect(site.announcements.map((entry) => entry.title).sort()).toEqual([
			"Short",
			"Site only",
		]);
		expect(
			site.items.filter((item) => item.kind === "announcement")
		).toHaveLength(2);
		expect(site.unread).toBe(2);
		expect((await heartbeat()).announcements).toEqual([
			expect.objectContaining({ title: "Game only" }),
			expect.objectContaining({ title: "Short" }),
		]);
		advance(6 * MINUTE);
		expect((await bell()).announcements.map((entry) => entry.title)).toEqual([
			"Site only",
		]);
	});

	test("reading and dismissing an announcement is the merc's own", async () => {
		const made = await announce();
		const id = `announcement:${made.id}`;
		signIn(ada);
		const item = (await bell()).items[0];
		expect(item).toMatchObject({
			id,
			kind: "announcement",
			readAt: null,
			title: "Maintenance tonight",
		});
		expect(
			(await send("POST", "/api/renown/notifications/read", { ids: [id] })).data
				.unread
		).toBe(0);
		await send("POST", "/api/renown/notifications/dismiss", { ids: [id] });
		expect(await bell()).toMatchObject({
			announcements: [],
			items: [],
			unread: 0,
		});
		signIn(ben);
		expect((await bell()).unread).toBe(1);
	});

	test(`at most ${ANNOUNCEMENT_LIVE_MAX} live at once; one taken down stays on record`, async () => {
		const made: Announcement[] = [];
		for (let index = 0; index < ANNOUNCEMENT_LIVE_MAX; index += 1) {
			made.push(await announce({ title: `Notice ${index}` }));
		}
		const sixth = await send(
			"POST",
			"/api/renown/admin/announcements",
			draft()
		);
		expect(sixth.status).toBe(409);
		expect(sixth.data.error).toContain("live then already");
		// Taking one down makes room.
		advance(MINUTE);
		const down = await send(
			"DELETE",
			`/api/renown/admin/announcements/${made[0]?.id}`
		);
		expect(down.status).toBe(200);
		expect((down.data.announcement as Announcement).endsAt).toBe(
			now().toISOString()
		);
		expect(
			(
				await send(
					"POST",
					"/api/renown/admin/announcements",
					draft({ title: "Room now" })
				)
			).status
		).toBe(201);
		const list = await request("/api/renown/admin/announcements");
		const { announcements } = (await list.json()) as {
			announcements: Announcement[];
		};
		expect(announcements).toHaveLength(ANNOUNCEMENT_LIVE_MAX + 1);
		expect(announcements[0]?.title).toBe("Room now");
		// Bringing the taken-down one back would make six.
		const back = await save(down.data.announcement, { endsAt: null });
		expect(back.status).toBe(409);
		expect(back.data.error).toContain("live then already");
		const renamed = await save(made[1], { title: "Renamed" });
		expect((renamed.data.announcement as Announcement).title).toBe("Renamed");
		expect(
			(await send("DELETE", "/api/renown/admin/announcements/nope")).status
		).toBe(404);
	});

	test("a post sent again after a lost answer is one announcement", async () => {
		signIn(admin, "admin");
		const post = (fields: Partial<AnnouncementDraft>) =>
			send("POST", "/api/renown/admin/announcements", {
				...draft(fields),
				key: "draft-one",
			});
		// A refused draft leaves its key free.
		expect((await post({ link: "ftp://x" })).status).toBe(400);
		const first = await post({ link: "/play" });
		expect(first.status).toBe(201);
		advance(MINUTE);
		expect(await post({ link: "/play" })).toEqual(first);
		const other = await post({ link: "/play", title: "Other words" });
		expect(other.status).toBe(409);
		expect(other.data.error).toContain("posted already");
		expect(database.documents("renown_announcements")).toHaveLength(1);
		expect(database.documents("renown_announcements")[0]?.title).toBe(
			"Maintenance tonight"
		);
	});

	test("a change is saved only over the version it was made from", async () => {
		const seen = await announce();
		advance(MINUTE);
		const newer = await save(seen, { body: "Back at ten." });
		expect(newer.status).toBe(200);
		const late = await save(seen, { title: "Late" });
		expect(late.status).toBe(409);
		expect(late.data.error).toContain("Somebody changed this announcement");
		expect((await save({ id: seen.id }, { title: "Old page" })).status).toBe(
			409
		);
		advance(MINUTE);
		await send("DELETE", `/api/renown/admin/announcements/${seen.id}`);
		const back = await save(newer.data.announcement, draft());
		expect(back.status).toBe(409);
		expect(back.data.error).toContain("took this announcement down");
		signIn(ada);
		expect((await bell()).announcements).toEqual([]);
		expect(database.documents("renown_announcements")[0]).toMatchObject({
			body: "Back at ten.",
			endsAt: now(),
			title: "Maintenance tonight",
		});
	});

	test("the sync answer carries the merc's unread count", async () => {
		await notify(ada.steamId, { body: "One", kind: "badge" });
		await announce({ audience: "site" });
		expect((await sync(ada.steamId)).notifications).toEqual({ unread: 2 });
	});
});
