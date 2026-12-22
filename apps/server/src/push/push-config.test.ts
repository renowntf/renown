import { describe, expect, test } from "bun:test";

// For its stand-in of the server's environment, which config.ts loads.
import "../notifications-routes-harness";

const { webPushConfig } = await import("./config");
const { readEndpoint, readPushTarget } = await import("./web-push");

// Made-up bytes of the right length, not keys of any server.
const PUBLIC_KEY = Buffer.alloc(65, 4).toString("base64url");
const PRIVATE_KEY = Buffer.alloc(32, 1).toString("base64url");

const READY = {
	VAPID_PRIVATE_KEY: PRIVATE_KEY,
	VAPID_PUBLIC_KEY: PUBLIC_KEY,
	VAPID_SUBJECT: "mailto:support@example.com",
	WEB_PUSH_ENABLED: "true",
};

describe("web push settings", () => {
	test("on with the switch and three usable values", () => {
		expect(webPushConfig(READY)).toEqual({
			privateKey: PRIVATE_KEY,
			publicKey: PUBLIC_KEY,
			subject: "mailto:support@example.com",
		});
	});

	test("off when nothing is set, as docker-compose passes it", () => {
		expect(webPushConfig({})).toBeNull();
		expect(
			webPushConfig({
				VAPID_PRIVATE_KEY: "",
				VAPID_PUBLIC_KEY: "",
				VAPID_SUBJECT: "",
				WEB_PUSH_ENABLED: "",
			})
		).toBeNull();
	});

	test("off when any one value is missing or wrong", () => {
		for (const change of [
			{ WEB_PUSH_ENABLED: "false" },
			{ WEB_PUSH_ENABLED: undefined },
			{ VAPID_PUBLIC_KEY: undefined },
			{ VAPID_PUBLIC_KEY: PRIVATE_KEY },
			{ VAPID_PRIVATE_KEY: PUBLIC_KEY },
			{ VAPID_PRIVATE_KEY: "not a key" },
			{ VAPID_SUBJECT: "support@example.com" },
		]) {
			expect(webPushConfig({ ...READY, ...change })).toBeNull();
		}
	});
});

describe("a browser's push address", () => {
	const keys = { auth: "a".repeat(22), p256dh: "b".repeat(87) };

	test("the push services of the browsers are taken", () => {
		for (const endpoint of [
			"https://fcm.googleapis.com/fcm/send/example",
			"https://updates.push.services.mozilla.com/wpush/v2/example",
			"https://web.push.apple.com/example",
			"https://wns2-par02p.notify.windows.com/w/?token=example",
		]) {
			expect(readPushTarget({ endpoint, keys })).toEqual({
				...keys,
				endpoint,
			});
		}
	});

	test("any other address is refused", () => {
		for (const endpoint of [
			"http://fcm.googleapis.com/fcm/send/example",
			"https://fcm.googleapis.com:8443/fcm/send/example",
			"https://user@fcm.googleapis.com/fcm/send/example",
			"https://fcm.googleapis.com.example.com/send",
			"https://notpush.apple.com/example",
			"https://127.0.0.1/send",
			"https://example.com/send",
			"not a url",
			`https://fcm.googleapis.com/${"x".repeat(1100)}`,
			7,
			null,
		]) {
			expect(readEndpoint({ endpoint })).toBeNull();
		}
		expect(readEndpoint(null)).toBeNull();
	});

	test("a subscription without usable keys is refused", () => {
		const endpoint = "https://fcm.googleapis.com/fcm/send/example";
		for (const wrong of [
			undefined,
			{},
			{ ...keys, auth: "short" },
			{ ...keys, p256dh: "no spaces allowed".repeat(5) },
		]) {
			expect(readPushTarget({ endpoint, keys: wrong })).toBeNull();
		}
	});
});
