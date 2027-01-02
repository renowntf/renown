import { describe, expect, test } from "bun:test";

// For its stand-in of the server's environment, which config.ts loads.
import "../notifications-routes-harness";

const { mailConfig, unsubscribeSecret } = await import("./config");

// Made-up values, not settings of any server.
const READY = {
	BETTER_AUTH_SECRET: "example-secret",
	BETTER_AUTH_URL: "https://api.example.com",
	EMAIL_ENABLED: "true",
	EMAIL_FROM: "Renown <no-reply@example.com>",
	RENOWN_WEB_URL: "https://example.com",
	USESEND_API_KEY: "example-key",
};

describe("mail settings", () => {
	test("on with the switch, a key and a sender", () => {
		expect(mailConfig(READY)).toMatchObject({
			apiUrl: "https://api.example.com",
			secret: "example-secret",
			siteUrl: "https://example.com",
		});
	});

	test("off when nothing is set, as docker-compose passes it", () => {
		expect(mailConfig({})).toBeNull();
		expect(
			mailConfig({
				...READY,
				EMAIL_ENABLED: "",
				EMAIL_FROM: "",
				EMAIL_REPLY_TO: "",
				USESEND_API_KEY: "",
				USESEND_URL: "",
			})
		).toBeNull();
	});

	test("off when any one value is missing or wrong", () => {
		for (const change of [
			{ EMAIL_ENABLED: undefined },
			{ EMAIL_ENABLED: "false" },
			{ USESEND_API_KEY: undefined },
			{ EMAIL_FROM: undefined },
			{ EMAIL_FROM: "Renown" },
			{ EMAIL_REPLY_TO: "support" },
			{ USESEND_URL: "send.example.com" },
			{ BETTER_AUTH_SECRET: undefined },
			{ BETTER_AUTH_URL: undefined },
			{ RENOWN_WEB_URL: undefined },
		]) {
			expect(mailConfig({ ...READY, ...change })).toBeNull();
		}
	});

	test("an unsubscribe link can be checked while mail is off", () => {
		expect(unsubscribeSecret({ ...READY, EMAIL_ENABLED: undefined })).toBe(
			"example-secret"
		);
	});
});
