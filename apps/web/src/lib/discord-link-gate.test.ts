import { afterEach, beforeEach, describe, expect, test } from "bun:test";

import { discordLinkOpen, type GateFetch } from "./discord-link-gate";

// The Discord link page opens only while the API's link routes are on: a
// read with no session answers 401 then, and 404 while the Discord app's
// values are unset. Anything else keeps the page on the site's 404.

const API = "http://localhost:8787";
let saved: { internal?: string; public?: string };

beforeEach(() => {
	saved = {
		internal: process.env.RENOWN_INTERNAL_API_URL,
		public: process.env.NEXT_PUBLIC_SERVER_URL,
	};
	delete process.env.RENOWN_INTERNAL_API_URL;
	process.env.NEXT_PUBLIC_SERVER_URL = API;
});

afterEach(() => {
	for (const [name, value] of [
		["RENOWN_INTERNAL_API_URL", saved.internal],
		["NEXT_PUBLIC_SERVER_URL", saved.public],
	] as const) {
		if (value === undefined) {
			delete process.env[name];
		} else {
			process.env[name] = value;
		}
	}
});

function answering(status: number) {
	const calls: { init: RequestInit; url: string }[] = [];
	const fetchApi: GateFetch = (input, init) => {
		calls.push({ init, url: input.toString() });
		return Promise.resolve(
			new Response(JSON.stringify({ error: "x" }), { status })
		);
	};
	return { calls, fetchApi };
}

describe("discordLinkOpen", () => {
	test("a guest's 401 opens the page; the read sends no cookie and keeps no copy", async () => {
		const { calls, fetchApi } = answering(401);
		expect(await discordLinkOpen(fetchApi)).toBe(true);
		expect(calls).toHaveLength(1);
		expect(calls[0]?.url).toBe(`${API}/api/renown/discord/link`);
		expect(calls[0]?.init.cache).toBe("no-store");
		expect(calls[0]?.init.credentials).toBe("omit");
	});

	test("404 (the app's values unset) and every other answer keep it shut", async () => {
		const statuses = [404, 200, 403, 500, 503];
		const open = await Promise.all(
			statuses.map((status) => discordLinkOpen(answering(status).fetchApi))
		);
		expect(open).toEqual(statuses.map(() => false));
	});

	test("no answer, or no API address, keeps it shut", async () => {
		expect(
			await discordLinkOpen(() => Promise.reject(new Error("offline")))
		).toBe(false);
		delete process.env.NEXT_PUBLIC_SERVER_URL;
		const { calls, fetchApi } = answering(401);
		expect(await discordLinkOpen(fetchApi)).toBe(false);
		expect(calls).toHaveLength(0);
	});

	test("the internal API address wins when set", async () => {
		process.env.RENOWN_INTERNAL_API_URL = "http://server:3000";
		const { calls, fetchApi } = answering(401);
		expect(await discordLinkOpen(fetchApi)).toBe(true);
		expect(calls[0]?.url).toBe("http://server:3000/api/renown/discord/link");
	});
});
