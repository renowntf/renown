import { afterAll, beforeAll, describe, expect, test } from "bun:test";

import type * as ApiModule from "./chat-api";

// A mute the API refused, since the merc's own lasts longer. Example data only.

const STANDING = {
	at: "2026-12-01T12:00:00.000Z",
	by: "Example Admin",
	name: "Example Merc",
	reason: "Example",
	steamId: "76561198000000002",
	until: null,
};
const MUTE = { minutes: 60, reason: "Example", steamId: STANDING.steamId };

const realFetch = globalThis.fetch;
let api: typeof ApiModule;
const sent: unknown[] = [];

function answer(_: URL, init: RequestInit): Promise<Response> {
	const body = JSON.parse(String(init.body)) as { over?: string };
	sent.push(body);
	return Promise.resolve(
		body.over === STANDING.at
			? Response.json({ log: [], mutes: [], reports: [] })
			: Response.json(
					{ error: "They are banned from chat already.", standing: STANDING },
					{ status: 409 }
				)
	);
}

beforeAll(async () => {
	// The web env needs an API address to load.
	process.env.NEXT_PUBLIC_SERVER_URL = "http://localhost:8787";
	globalThis.fetch = answer as unknown as typeof fetch;
	api = await import("./chat-api");
});

afterAll(() => {
	globalThis.fetch = realFetch;
});

describe("A mute over a longer one", () => {
	test("hands back the one in force, and goes through once it names it", async () => {
		expect(await api.muteChatMerc(MUTE)).toEqual({
			result: {
				error: "They are banned from chat already.",
				ok: false,
				status: 409,
			},
			standing: STANDING,
		});
		const { result, standing } = await api.muteChatMerc({
			...MUTE,
			over: STANDING.at,
		});
		expect(result.ok).toBe(true);
		expect(standing).toBeNull();
		expect(sent).toEqual([MUTE, { ...MUTE, over: STANDING.at }]);
	});
});
