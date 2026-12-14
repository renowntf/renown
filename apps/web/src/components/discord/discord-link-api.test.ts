import { afterEach, beforeAll, describe, expect, test } from "bun:test";

import type * as ApiModule from "./discord-link-api";

// The Discord link page's calls: the address, the method, the cookie and the
// body each sends, and how each answer is read. Example data only.

const API = "http://localhost:8787";
const CODE = `${"a".repeat(22)}.${"b".repeat(22)}`;
let api: typeof ApiModule;
const realFetch = globalThis.fetch;

beforeAll(async () => {
	process.env.NEXT_PUBLIC_SERVER_URL = API;
	api = await import("./discord-link-api");
});

afterEach(() => {
	globalThis.fetch = realFetch;
});

interface Sent {
	init: RequestInit;
	url: string;
}

/** Answers every call with one status and body, and keeps what was sent. */
function answer(status: number, body: unknown): Sent[] {
	const sent: Sent[] = [];
	globalThis.fetch = ((input: URL | string, init: RequestInit) => {
		sent.push({ init, url: input.toString() });
		return Promise.resolve(new Response(JSON.stringify(body), { status }));
	}) as typeof fetch;
	return sent;
}

describe("discord-link-api", () => {
	test("readCurrentLink: a GET with the session cookie and no copy kept", async () => {
		const sent = answer(200, { link: null });
		expect(await api.readCurrentLink()).toEqual({ data: null, ok: true });
		expect(sent[0]?.url).toBe(`${API}/api/renown/discord/link`);
		expect(sent[0]?.init).toMatchObject({
			cache: "no-store",
			credentials: "include",
			method: "GET",
		});
		expect(sent[0]?.init.body).toBeUndefined();
	});

	test("previewLink and askLink send only the code, as JSON", async () => {
		const preview = answer(200, {
			discordName: "Ada on Discord",
			expiresAt: "2026-12-10T09:10:00.000Z",
			replaces: null,
		});
		const shown = await api.previewLink(CODE);
		expect(shown.ok && shown.data.discordName).toBe("Ada on Discord");
		expect(preview[0]?.url).toBe(`${API}/api/renown/discord/link/preview`);
		expect(preview[0]?.init.method).toBe("POST");
		expect(JSON.parse(String(preview[0]?.init.body))).toEqual({ code: CODE });

		const ask = answer(200, {
			askedByYou: true,
			discordHandle: "ada",
			discordName: "Ada on Discord",
			expiresAt: "2026-12-10T09:10:00.000Z",
			replaces: null,
		});
		const asked = await api.askLink(CODE);
		expect(asked.ok && asked.data).toMatchObject({
			askedByYou: true,
			discordHandle: "ada",
			discordName: "Ada on Discord",
		});
		expect(ask[0]?.url).toBe(`${API}/api/renown/discord/link`);
		expect(ask[0]?.init.method).toBe("POST");
		expect(JSON.parse(String(ask[0]?.init.body))).toEqual({ code: CODE });
		// An answer that is not the asked page is a failure, never a link.
		answer(200, { link: { discordName: "Ada on Discord" } });
		expect((await api.askLink(CODE)).ok).toBe(false);
	});

	test("removeLink: a DELETE that reads whether a link went", async () => {
		const sent = answer(200, { removed: true });
		expect(await api.removeLink()).toEqual({ data: true, ok: true });
		expect(sent[0]?.init.method).toBe("DELETE");
		answer(200, { removed: false });
		expect(await api.removeLink()).toEqual({ data: false, ok: true });
	});

	test("a refusal comes back worded; an unknown answer or no answer is a failure", async () => {
		answer(410, { error: "Used." });
		expect(await api.askLink(CODE)).toEqual({
			ok: false,
			refusal: { kind: "gone", text: "Used." },
		});
		answer(404, { error: "Not found" });
		expect(await api.readCurrentLink()).toEqual({
			ok: false,
			refusal: { kind: "off" },
		});
		answer(200, { something: "else" });
		const unknown = await api.readCurrentLink();
		expect(unknown.ok).toBe(false);
		globalThis.fetch = (() =>
			Promise.reject(new Error("offline"))) as unknown as typeof fetch;
		const offline = await api.removeLink();
		expect(!offline.ok && offline.refusal.kind).toBe("failed");
	});
});
