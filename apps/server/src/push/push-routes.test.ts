import { beforeEach, describe, expect, test } from "bun:test";
import { PUSH_DEFAULTS } from "@renown/game-data";

import {
	ada,
	ben,
	database,
	request,
	send,
	signIn,
	testEnv,
	useNotificationRoutes,
} from "../notifications-routes-harness";

useNotificationRoutes();

const PATH = "/api/renown/notifications/push";
const PUBLIC_KEY = Buffer.alloc(65, 4).toString("base64url");

beforeEach(() => {
	testEnv.VAPID_PRIVATE_KEY = Buffer.alloc(32, 1).toString("base64url");
	testEnv.VAPID_PUBLIC_KEY = PUBLIC_KEY;
	testEnv.VAPID_SUBJECT = "mailto:support@example.com";
	testEnv.WEB_PUSH_ENABLED = "true";
});

function browser(name: string) {
	return {
		endpoint: `https://fcm.googleapis.com/fcm/send/${name}`,
		expirationTime: null,
		keys: { auth: "a".repeat(22), p256dh: "b".repeat(87) },
	};
}

function owners(): unknown[] {
	return database
		.documents("renown_push_subscriptions")
		.map((stored) => stored.userId);
}

describe("browser notification routes", () => {
	test("answer 404 while the server has them off", async () => {
		testEnv.WEB_PUSH_ENABLED = undefined;
		signIn(ada);
		expect((await request(PATH)).status).toBe(404);
		expect((await send("POST", `${PATH}/subscribe`, browser("a"))).status).toBe(
			404
		);
		expect(owners()).toEqual([]);
	});

	test("are for signed-in mercs", async () => {
		expect((await request(PATH)).status).toBe(401);
		expect((await send("POST", `${PATH}/subscribe`, browser("a"))).status).toBe(
			401
		);
	});

	test("give the public key and the switches as they start", async () => {
		signIn(ada);
		const response = await request(PATH);
		expect(await response.json()).toEqual({
			publicKey: PUBLIC_KEY,
			settings: PUSH_DEFAULTS,
		});
		expect(response.headers.get("cache-control")).toContain("no-store");
	});

	test("one switch changes and the others stay", async () => {
		signIn(ada);
		await send("POST", `${PATH}/settings`, { party: false });
		const second = await send("POST", `${PATH}/settings`, { community: true });
		expect(second.data.settings).toEqual({
			...PUSH_DEFAULTS,
			community: true,
			party: false,
		});
		signIn(ben);
		const other = await request(PATH);
		expect(await other.json()).toMatchObject({ settings: PUSH_DEFAULTS });
	});

	test("refuse switches there are not", async () => {
		signIn(ada);
		for (const body of [{}, { trades: true }, { party: "yes" }, [], null]) {
			expect((await send("POST", `${PATH}/settings`, body)).status).toBe(400);
		}
	});

	test("a browser is kept once and refused at an unknown address", async () => {
		signIn(ada);
		await send("POST", `${PATH}/subscribe`, browser("a"));
		const again = await send("POST", `${PATH}/subscribe`, browser("a"));
		expect(again.status).toBe(200);
		expect(owners()).toEqual([ada.id]);
		const wrong = await send("POST", `${PATH}/subscribe`, {
			...browser("a"),
			endpoint: "https://example.com/send",
		});
		expect(wrong.status).toBe(400);
		expect(owners()).toEqual([ada.id]);
	});

	test("a browser belongs to the last merc who turned it on", async () => {
		signIn(ada);
		await send("POST", `${PATH}/subscribe`, browser("shared"));
		signIn(ben);
		await send("POST", `${PATH}/subscribe`, browser("shared"));
		expect(owners()).toEqual([ben.id]);
	});

	test("only its own merc turns a browser off", async () => {
		signIn(ada);
		await send("POST", `${PATH}/subscribe`, browser("a"));
		const { endpoint } = browser("a");
		signIn(ben);
		await send("POST", `${PATH}/unsubscribe`, { endpoint });
		expect(owners()).toEqual([ada.id]);
		signIn(ada);
		await send("POST", `${PATH}/unsubscribe`, { endpoint });
		expect(owners()).toEqual([]);
	});
});
