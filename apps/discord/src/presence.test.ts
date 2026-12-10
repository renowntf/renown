import { describe, expect, test } from "bun:test";

import {
	DEFAULT_HEALTH_PORT,
	DEFAULT_PRESENCE_TEXT,
	healthResponse,
	presenceConfig,
} from "./presence";

const TOKEN = "MTIzNDU2Nzg5MDEyMzQ1Njc4.fake-token.do-not-log";

describe("presenceConfig", () => {
	test("needs a token, and the problem never holds one", () => {
		for (const value of [undefined, "", "   "]) {
			const result = presenceConfig({ DISCORD_BOT_TOKEN: value });
			expect(result).toEqual({ problem: "DISCORD_BOT_TOKEN is missing." });
		}
		const bad = presenceConfig({ DISCORD_BOT_TOKEN: TOKEN, PORT: "nope" });
		expect(JSON.stringify(bad)).not.toContain(TOKEN);
	});

	test("defaults: Playing renown.tf, health on 3020", () => {
		expect(presenceConfig({ DISCORD_BOT_TOKEN: ` ${TOKEN} ` })).toEqual({
			config: {
				activity: { name: DEFAULT_PRESENCE_TEXT, type: 0 },
				port: DEFAULT_HEALTH_PORT,
				token: TOKEN,
			},
		});
	});

	test("takes the text, type and port, and drops a Bot prefix", () => {
		expect(
			presenceConfig({
				DISCORD_BOT_TOKEN: `Bot ${TOKEN}`,
				DISCORD_PRESENCE_TEXT: "  Mann vs. Machine ",
				DISCORD_PRESENCE_TYPE: "3",
				PORT: "4000",
			})
		).toEqual({
			config: {
				activity: { name: "Mann vs. Machine", type: 3 },
				port: 4000,
				token: TOKEN,
			},
		});
	});

	test("refuses an unknown activity type or port", () => {
		for (const type of ["1", "4", "x", "-1"]) {
			expect(
				"problem" in
					presenceConfig({
						DISCORD_BOT_TOKEN: TOKEN,
						DISCORD_PRESENCE_TYPE: type,
					})
			).toBe(true);
		}
		for (const port of ["0", "70000", "3.5"]) {
			expect(
				"problem" in presenceConfig({ DISCORD_BOT_TOKEN: TOKEN, PORT: port })
			).toBe(true);
		}
	});

	test("caps the activity text at 128 characters", () => {
		const result = presenceConfig({
			DISCORD_BOT_TOKEN: TOKEN,
			DISCORD_PRESENCE_TEXT: "x".repeat(300),
		});
		expect("config" in result && result.config.activity.name.length).toBe(128);
	});
});

describe("healthResponse", () => {
	test("200 connected true while online, 503 false otherwise", async () => {
		const up = healthResponse(new Request("http://x/health"), () => true);
		expect(up.status).toBe(200);
		expect(await up.json()).toEqual({ connected: true });
		const down = healthResponse(new Request("http://x/health"), () => false);
		expect(down.status).toBe(503);
		expect(await down.json()).toEqual({ connected: false });
	});

	test("404 for any other path", () => {
		expect(healthResponse(new Request("http://x/"), () => true).status).toBe(
			404
		);
	});
});
