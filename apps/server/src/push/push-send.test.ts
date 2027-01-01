import { afterAll, beforeEach, describe, expect, test } from "bun:test";

import {
	ada,
	admin,
	advance,
	ben,
	cal,
	database,
	db,
	notify,
	now,
	send,
	signIn,
	testEnv,
	useNotificationRoutes,
} from "../notifications-routes-harness";
import { crash, interruptedDb } from "../test-helpers/interrupted-db";
import type { PushDelivery, PushPayload, PushResult } from "./web-push";

const {
	allowAnnouncementPushes,
	endAnnouncementPushes,
	pushAnnouncements,
	pushTuning,
} = await import("./push-send");
const { savePushSettings, savePushSubscription } = await import("./push-store");

useNotificationRoutes();

interface Sent {
	delivery: PushDelivery;
	endpoint: string;
	payload: PushPayload;
}

const SUBSCRIPTIONS = "renown_push_subscriptions";
const realSend = pushTuning.send;
let sent: Sent[] = [];
let answer: () => Promise<PushResult> = () => Promise.resolve("sent");

beforeEach(() => {
	testEnv.VAPID_PRIVATE_KEY = Buffer.alloc(32, 1).toString("base64url");
	testEnv.VAPID_PUBLIC_KEY = Buffer.alloc(65, 4).toString("base64url");
	testEnv.VAPID_SUBJECT = "mailto:support@example.com";
	testEnv.WEB_PUSH_ENABLED = "true";
	sent = [];
	answer = () => Promise.resolve("sent");
	allowAnnouncementPushes();
	// No test talks to a push service.
	pushTuning.send = (target, payload, delivery) => {
		sent.push({ delivery, endpoint: target.endpoint, payload });
		return answer();
	};
});

afterAll(() => {
	allowAnnouncementPushes();
	pushTuning.send = realSend;
	testEnv.WEB_PUSH_ENABLED = undefined;
});

/** Lets what `notifyDb` left running come to its end. */
function settle(): Promise<void> {
	return new Promise((done) => setTimeout(done, 20));
}

function endpoint(name: string): string {
	return `https://fcm.googleapis.com/fcm/send/${name}`;
}

async function turnOn(
	merc: { id: string; steamId: string | null },
	name: string,
	sessionId: string | null = null
): Promise<void> {
	await savePushSubscription(
		db(),
		{ sessionId, steamId: merc.steamId, userId: merc.id },
		{ auth: "auth", endpoint: endpoint(name), p256dh: "p256dh" },
		now()
	);
}

function kept(): unknown[] {
	return database.documents(SUBSCRIPTIONS).map((stored) => stored.endpoint);
}

const READY = {
	body: "Press Ready to keep your place.",
	dedupeKey: "queue_ready:example",
	kind: "queue_ready",
	link: "/play",
} as const;

describe("a notification in a merc's browsers", () => {
	test("goes to every browser of that merc only, once", async () => {
		await turnOn(ada, "ada-pc");
		await turnOn(ada, "ada-phone");
		await turnOn(ben, "ben-pc");
		expect(await notify(ada.steamId, READY)).toBe(true);
		expect(await notify(ada.steamId, READY)).toBe(false);
		await settle();
		expect(sent.map((one) => one.endpoint).sort()).toEqual([
			endpoint("ada-pc"),
			endpoint("ada-phone"),
		]);
		const stored = database.documents("renown_notifications")[0];
		expect(sent[0]?.payload).toEqual({
			at: now().toISOString(),
			body: READY.body,
			tag: String(stored?._id),
			title: "Your match is ready!",
			url: "/play",
		});
	});

	test("a ready match is urgent and does not outlive its hold", async () => {
		await turnOn(ada, "ada-pc");
		await notify(ada.steamId, {
			...READY,
			expiresAt: new Date(now().getTime() + 45_000),
		});
		await settle();
		expect(sent[0]?.delivery).toEqual({ ttlSeconds: 45, urgency: "high" });
	});

	test("is not sent for a category that is off", async () => {
		await turnOn(ada, "ada-pc");
		const level = { body: "Level 5", dedupeKey: "level:5" };
		await notify(ada.steamId, { ...level, kind: "level_up" });
		await settle();
		expect(sent).toEqual([]);
		await savePushSettings(
			db(),
			ada.id,
			{ party: false, progress: true },
			now()
		);
		await notify(ada.steamId, READY);
		await notify(ada.steamId, {
			...level,
			dedupeKey: "level:6",
			kind: "level_up",
		});
		await settle();
		expect(sent.map((one) => one.payload.title)).toEqual(["Level up!"]);
		expect(sent[0]?.delivery.urgency).toBe("normal");
	});

	test("says nothing private and opens no other site", async () => {
		await turnOn(ada, "ada-pc");
		await savePushSettings(db(), ada.id, { community: true }, now());
		await notify(ada.steamId, {
			body: "Example Gray: a private line",
			dedupeKey: "chat_mention:example",
			kind: "chat_mention",
			link: "https://example.com/elsewhere",
			pushBody: "Open the global chat to read it.",
		});
		await settle();
		expect(sent[0]?.payload.body).toBe("Open the global chat to read it.");
		expect(sent[0]?.payload.url).toBe("/");
		expect(database.documents("renown_notifications")[0]?.body).toBe(
			"Example Gray: a private line"
		);
	});

	test("a browser that is gone or signed out is forgotten", async () => {
		database.seed("session", [
			{ _id: "live-session", expiresAt: new Date(now().getTime() + 60_000) },
		]);
		await turnOn(ada, "signed-in", "live-session");
		await turnOn(ada, "signed-out", "ended-session");
		await notify(ada.steamId, READY);
		await settle();
		expect(sent.map((one) => one.endpoint)).toEqual([endpoint("signed-in")]);
		expect(kept()).toEqual([endpoint("signed-in")]);

		answer = () => Promise.resolve("gone");
		await notify(ada.steamId, { ...READY, dedupeKey: "queue_ready:second" });
		await settle();
		expect(kept()).toEqual([]);
	});

	test("a browser whose sign-in ran out is forgotten", async () => {
		database.seed("session", [
			{ _id: "short-session", expiresAt: new Date(now().getTime() + 60_000) },
		]);
		await turnOn(ada, "ada-pc", "short-session");
		await notify(ada.steamId, READY);
		await settle();
		expect(sent).toHaveLength(1);

		// The row is still there: nobody came back to clear it.
		advance(60_000);
		await notify(ada.steamId, { ...READY, dedupeKey: "queue_ready:second" });
		await settle();
		expect(database.documents("session")).toHaveLength(1);
		expect(sent).toHaveLength(1);
		expect(kept()).toEqual([]);
	});

	test("a push service that fails or hangs changes nothing here", async () => {
		await turnOn(ada, "ada-pc");
		answer = () => Promise.reject(new Error("Example outage"));
		expect(await notify(ada.steamId, READY)).toBe(true);
		await settle();
		answer = () => new Promise<PushResult>(() => undefined);
		expect(
			await notify(ada.steamId, { ...READY, dedupeKey: "queue_ready:second" })
		).toBe(true);
		expect(database.documents("renown_notifications")).toHaveLength(2);
		expect(kept()).toEqual([endpoint("ada-pc")]);
	});

	test("nothing is sent while the server has it off", async () => {
		await turnOn(ada, "ada-pc");
		testEnv.WEB_PUSH_ENABLED = undefined;
		await notify(ada.steamId, READY);
		await settle();
		expect(sent).toEqual([]);
	});
});

describe("an announcement in the browsers", () => {
	async function announce(fields: Record<string, unknown> = {}): Promise<void> {
		signIn(admin, "admin");
		const made = await send("POST", "/api/renown/admin/announcements", {
			audience: "everyone",
			body: "The servers rest for an hour tonight.",
			endsAt: null,
			link: null,
			severity: "maintenance",
			startsAt: null,
			title: "Maintenance tonight",
			...fields,
		});
		expect(made.status).toBe(201);
	}

	test("reaches every browser whose switch is on, once", async () => {
		await turnOn(ada, "ada-pc");
		await turnOn(ben, "ben-pc");
		await turnOn({ id: "email-only", steamId: null }, "email-pc");
		await turnOn(cal, "cal-pc");
		await savePushSettings(db(), cal.id, { announcements: false }, now());
		await announce();
		await pushAnnouncements(db(), now());
		await pushAnnouncements(db(), now());
		expect(sent.map((one) => one.endpoint).sort()).toEqual([
			endpoint("ada-pc"),
			endpoint("ben-pc"),
			endpoint("email-pc"),
		]);
		expect(sent[0]?.payload.tag).toStartWith("announcement:");
		expect(sent[0]?.payload.title).toBe("Maintenance tonight");
	});

	test("waits for its start, and an old one stays unsent", async () => {
		await turnOn(ada, "ada-pc");
		await announce({
			startsAt: new Date(now().getTime() + 10 * 60_000).toISOString(),
		});
		await pushAnnouncements(db(), now());
		expect(sent).toEqual([]);
		advance(11 * 60_000);
		await pushAnnouncements(db(), now());
		expect(sent).toHaveLength(1);

		await announce({ title: "An older one" });
		advance(2 * 60 * 60_000);
		await pushAnnouncements(db(), now());
		expect(sent).toHaveLength(1);
	});

	describe("to more browsers than one batch", () => {
		const ANNOUNCEMENTS = "renown_announcements";
		/** Three batches: 100, 100 and 50. */
		const BROWSERS = 250;
		/** The writes of a round: it begins, then saves its place per batch. */
		const SECOND_BATCH = 3;
		const LEASE_OVER_MS = 61_000;

		beforeEach(async () => {
			database.seed(
				SUBSCRIPTIONS,
				Array.from({ length: BROWSERS }, (_, index) => {
					const name = `browser-${String(index).padStart(3, "0")}`;
					return {
						_id: name,
						auth: "auth",
						endpoint: endpoint(name),
						p256dh: "p256dh",
						sessionId: null,
						steamId: null,
						userId: name,
					};
				})
			);
			await announce();
		});

		/** Each browser that got it, however often. */
		function reached(): number {
			return new Set(sent.map((one) => one.endpoint)).size;
		}

		async function stopAtSecondBatch(): Promise<void> {
			const stopping = interruptedDb(
				database,
				ANNOUNCEMENTS,
				SECOND_BATCH,
				crash
			);
			await expect(pushAnnouncements(stopping, now())).rejects.toThrow(
				"Example crash"
			);
			expect(sent).toHaveLength(100);
		}

		test("goes on where a restart stopped it, to nobody twice", async () => {
			await stopAtSecondBatch();
			// The API that stopped may still be sending: not yet.
			await pushAnnouncements(db(), now());
			expect(sent).toHaveLength(100);
			advance(LEASE_OVER_MS);
			await pushAnnouncements(db(), now());
			expect(sent).toHaveLength(BROWSERS);
			expect(reached()).toBe(BROWSERS);
			advance(LEASE_OVER_MS);
			await pushAnnouncements(db(), now());
			expect(sent).toHaveLength(BROWSERS);
		});

		test("a stop waits for the batch on its way, the next API sends the rest", async () => {
			let arrive: () => void = () => undefined;
			const arrived = new Promise<void>((done) => {
				arrive = done;
			});
			answer = () => arrived.then(() => "sent" as const);
			const round = pushAnnouncements(db(), now());
			while (sent.length < 100) {
				await settle();
			}
			let isEnded = false;
			const ended = endAnnouncementPushes().then(() => {
				isEnded = true;
			});
			await settle();
			expect(isEnded).toBe(false);
			arrive();
			await Promise.all([ended, round]);
			expect(sent).toHaveLength(100);

			allowAnnouncementPushes();
			advance(LEASE_OVER_MS);
			await pushAnnouncements(db(), now());
			expect(sent).toHaveLength(BROWSERS);
			expect(reached()).toBe(BROWSERS);
		});

		test("goes on after its first hour, not after a day", async () => {
			await stopAtSecondBatch();
			advance(25 * 60 * 60_000);
			await pushAnnouncements(db(), now());
			expect(sent).toHaveLength(100);
			advance(-23 * 60 * 60_000);
			await pushAnnouncements(db(), now());
			expect(reached()).toBe(BROWSERS);
		});

		test("two APIs at once send it once", async () => {
			await Promise.all([
				pushAnnouncements(db(), now()),
				pushAnnouncements(db(), now()),
			]);
			expect(sent).toHaveLength(BROWSERS);
			expect(reached()).toBe(BROWSERS);
		});

		test("an API that hung stops when another one took over", async () => {
			const hanging = interruptedDb(
				database,
				ANNOUNCEMENTS,
				SECOND_BATCH,
				async () => {
					advance(LEASE_OVER_MS);
					await pushAnnouncements(db(), now());
				}
			);
			await pushAnnouncements(hanging, now());
			expect(sent).toHaveLength(BROWSERS);
			expect(reached()).toBe(BROWSERS);
		});

		test("one that an API before this change sent stays as it is", async () => {
			const [stored] = database.documents(ANNOUNCEMENTS);
			await database
				.collection(ANNOUNCEMENTS)
				.updateOne({ _id: stored?._id }, { $set: { pushedAt: now() } });
			advance(LEASE_OVER_MS);
			await pushAnnouncements(db(), now());
			expect(sent).toEqual([]);
		});
	});
});
