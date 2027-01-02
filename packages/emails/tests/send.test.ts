import { describe, expect, test } from "bun:test";
import {
	backoffMs,
	createEmailProvider,
	type EmailLogger,
	type EmailProviderOptions,
	emailKey,
	emailProviderFromEnv,
	hashForKey,
	isPlaceholderAddress,
	type OutgoingEmail,
	providerIdempotencyKey,
	redactText,
	retryAfterMs,
	type SendResult,
	sendInBackground,
} from "../src/send/index";

// Only ever the SES simulator: a real send in a test must not bounce.
const TO = "success@simulator.amazonses.com";
const KEY = "us_live_secret_key_do_not_log_123456";
const CODE = "482913";
const LINK =
	"https://api.renown.tf/api/auth/verify-email?token=tok_abcdefghijklmnopqrstuvwxyz";

const EMAIL: OutgoingEmail = {
	html: `<p>Your code is ${CODE}. <a href="${LINK}">Confirm</a></p>`,
	idempotencyKey: emailKey("verify", "user-1", hashForKey(LINK)),
	subject: "Confirm your email for Renown",
	template: "verify-email",
	text: `Your code is ${CODE}. ${LINK}`,
	to: TO,
};

interface Call {
	init: RequestInit;
	url: string;
}

function recorder() {
	const lines: string[] = [];
	const logger: EmailLogger = {
		info: (message, fields) =>
			lines.push(`${message} ${JSON.stringify(fields)}`),
		warn: (message, fields) =>
			lines.push(`${message} ${JSON.stringify(fields)}`),
	};
	return { lines, logger };
}

function setup(
	responses: (Response | Error | "hang")[],
	options: Partial<EmailProviderOptions> = {}
) {
	const calls: Call[] = [];
	const sleeps: number[] = [];
	const log = recorder();
	const fakeFetch = ((url: string, init: RequestInit) => {
		calls.push({ init, url });
		const next = responses.shift() ?? new Response("{}", { status: 200 });
		if (next === "hang") {
			return new Promise<Response>((_resolve, reject) => {
				init.signal?.addEventListener("abort", () =>
					reject(init.signal?.reason ?? new Error("aborted"))
				);
			});
		}
		if (next instanceof Error) {
			return Promise.reject(next);
		}
		return Promise.resolve(next);
	}) as unknown as typeof fetch;
	const provider = createEmailProvider({
		apiKey: KEY,
		fetch: fakeFetch,
		from: "Renown <no-reply@renown.tf>",
		logger: log.logger,
		random: () => 0,
		replyTo: "support@titan.tf",
		sleep: (ms) => {
			sleeps.push(ms);
			return Promise.resolve();
		},
		...options,
	});
	return { calls, lines: log.lines, provider, sleeps };
}

function header(call: Call | undefined, name: string): string | undefined {
	return (call?.init.headers as Record<string, string> | undefined)?.[name];
}

function expectNoSecrets(lines: string[]) {
	const all = lines.join("\n");
	expect(all).not.toContain(KEY);
	expect(all).not.toContain(TO);
	expect(all).not.toContain(CODE);
	expect(all).not.toContain(LINK);
	expect(all).not.toContain("tok_abcdefghijklmnopqrstuvwxyz");
}

describe("provider", () => {
	test("success: one POST to useSend with html, text, from, replyTo and a Bearer key", async () => {
		const { calls, provider } = setup([
			Response.json({ emailId: "em_1" }, { status: 200 }),
		]);
		const result = await provider.send(EMAIL);
		expect(result).toEqual({ id: "em_1", ok: true });
		expect(calls).toHaveLength(1);
		expect(calls[0]?.url).toBe("https://send.amajor.ai/api/v1/emails");
		expect(calls[0]?.init.method).toBe("POST");
		expect(header(calls[0], "Authorization")).toBe(`Bearer ${KEY}`);
		const body = JSON.parse(String(calls[0]?.init.body));
		expect(body).toEqual({
			from: "Renown <no-reply@renown.tf>",
			html: EMAIL.html,
			replyTo: "support@titan.tf",
			subject: EMAIL.subject,
			text: EMAIL.text,
			to: [TO],
		});
		expect(calls[0]?.init.signal).toBeInstanceOf(AbortSignal);
	});

	test("USESEND_URL overrides the origin; no replyTo when unset", async () => {
		const { calls, provider } = setup([], {
			replyTo: null,
			url: "https://mail.example.org/",
		});
		await provider.send(EMAIL);
		expect(calls[0]?.url).toBe("https://mail.example.org/api/v1/emails");
		expect(JSON.parse(String(calls[0]?.init.body))).not.toHaveProperty(
			"replyTo"
		);
	});

	test("the mail's own headers go in the body, not in the request", async () => {
		const { calls, provider } = setup([]);
		const headers = {
			"List-Unsubscribe": "<https://api.renown.tf/off?token=t>",
			"List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
		};
		await provider.send({ ...EMAIL, headers });
		expect(JSON.parse(String(calls[0]?.init.body)).headers).toEqual(headers);
		expect(header(calls[0], "List-Unsubscribe")).toBeUndefined();
	});

	test("idempotency header present, hashed, and the same on every retry", async () => {
		const { calls, provider } = setup([
			new Response("down", { status: 503 }),
			new Response("{}", { status: 200 }),
		]);
		await provider.send(EMAIL);
		const first = header(calls[0], "Idempotency-Key");
		expect(first).toBe(providerIdempotencyKey(EMAIL.idempotencyKey ?? ""));
		expect(first).toMatch(/^renown-email-v1:[0-9a-f]{64}$/);
		expect(first).not.toContain("user-1");
		expect(header(calls[1], "Idempotency-Key")).toBe(first);
	});

	test("without a caller key each send still gets one", async () => {
		const { calls, provider } = setup([]);
		await provider.send({ ...EMAIL, idempotencyKey: undefined });
		await provider.send({ ...EMAIL, idempotencyKey: undefined });
		const a = header(calls[0], "Idempotency-Key");
		const b = header(calls[1], "Idempotency-Key");
		expect(a).toMatch(/^renown-email-v1:/);
		expect(a).not.toBe(b);
	});

	test("retries on 503 with backoff, then succeeds", async () => {
		const { calls, provider, sleeps } = setup([
			new Response("unavailable", { status: 503 }),
			new Response("unavailable", { status: 502 }),
			Response.json({ id: "em_2" }),
		]);
		expect(await provider.send(EMAIL)).toEqual({ id: "em_2", ok: true });
		expect(calls).toHaveLength(3);
		expect(sleeps).toEqual([500, 1000]);
	});

	test("gives up after 3 tries on 5xx", async () => {
		const { calls, provider } = setup([
			new Response("", { status: 500 }),
			new Response("", { status: 500 }),
			new Response("", { status: 500 }),
		]);
		expect(await provider.send(EMAIL)).toEqual({
			ok: false,
			reason: "unavailable",
			status: 500,
		});
		expect(calls).toHaveLength(3);
	});

	test("429 waits as long as Retry-After says", async () => {
		const { provider, sleeps } = setup([
			new Response("slow down", {
				headers: { "Retry-After": "2" },
				status: 429,
			}),
			new Response("{}", { status: 200 }),
		]);
		expect((await provider.send(EMAIL)).ok).toBe(true);
		expect(sleeps).toEqual([2000]);
	});

	test("no retry on 400 or 403", async () => {
		for (const status of [400, 403]) {
			const { calls, provider } = setup([
				new Response(`bad from ${TO}`, { status }),
			]);
			expect(await provider.send(EMAIL)).toEqual({
				ok: false,
				reason: "rejected",
				status,
			});
			expect(calls).toHaveLength(1);
		}
	});

	test("network errors are retried", async () => {
		const { calls, provider } = setup([
			new TypeError("fetch failed"),
			new Response("{}", { status: 200 }),
		]);
		expect((await provider.send(EMAIL)).ok).toBe(true);
		expect(calls).toHaveLength(2);
	});

	test("a request that hangs times out, is retried with the same key, then fails", async () => {
		const { calls, lines, provider } = setup(["hang", "hang", "hang"], {
			timeoutMs: 20,
		});
		expect(await provider.send(EMAIL)).toEqual({
			ok: false,
			reason: "timeout",
		});
		expect(calls).toHaveLength(3);
		expect(
			lines.filter((l) => l.startsWith("email send timed out"))
		).toHaveLength(3);
	});

	test("dev with no key: does not throw, sends nothing, logs one redacted line", async () => {
		const { calls, lines, provider } = setup([], { apiKey: "" });
		expect(provider.configured).toBe(false);
		expect(await provider.send(EMAIL)).toEqual({
			ok: false,
			reason: "not_configured",
		});
		expect(calls).toHaveLength(0);
		expect(lines).toHaveLength(1);
		expect(lines[0]).toContain("verify-email");
		expect(lines[0]).toContain("simulator.amazonses.com");
		expectNoSecrets(lines);
	});

	test("Steam placeholder addresses are never mailed", async () => {
		const { calls, provider } = setup([]);
		const result = await provider.send({
			...EMAIL,
			to: "steam-76561198000000001@renown.tf",
		});
		expect(result).toEqual({ ok: false, reason: "undeliverable" });
		expect(calls).toHaveLength(0);
	});

	test("nothing secret in any log line, even when useSend echoes the request", async () => {
		const echo = `refused ${TO} code ${CODE} link ${LINK} key ${KEY}`;
		const { lines, provider } = setup([
			new Response(echo, { status: 500 }),
			new TypeError(`connect failed for ${LINK}`),
			new Response(echo, { status: 422 }),
		]);
		await provider.send(EMAIL);
		expect(lines.length).toBe(3);
		expectNoSecrets(lines);
	});

	test("a broken logger still never throws", async () => {
		const provider = createEmailProvider({
			apiKey: KEY,
			fetch: (() =>
				Promise.resolve(
					new Response("", { status: 500 })
				)) as unknown as typeof fetch,
			from: "Renown <no-reply@renown.tf>",
			logger: {
				info: () => {
					throw new Error("logger down");
				},
				warn: () => {
					throw new Error("logger down");
				},
			},
			sleep: () => Promise.resolve(),
		});
		const result = await provider.send(EMAIL);
		expect(result.ok).toBe(false);
	});

	test("sendInBackground returns at once and reports the result", async () => {
		const { provider } = setup([]);
		const done = new Promise<SendResult>((resolve) => {
			const returned = sendInBackground(provider, EMAIL, resolve);
			expect(returned).toBeUndefined();
		});
		expect((await done).ok).toBe(true);
	});

	test("emailProviderFromEnv reads the mail settings", async () => {
		const calls: Call[] = [];
		const provider = emailProviderFromEnv(
			{
				EMAIL_ENABLED: "true",
				EMAIL_FROM: " Renown <no-reply@renown.tf> ",
				EMAIL_REPLY_TO: "support@titan.tf",
				USESEND_API_KEY: KEY,
				USESEND_URL: "",
			},
			{
				fetch: ((url: string, init: RequestInit) => {
					calls.push({ init, url });
					return Promise.resolve(new Response("{}"));
				}) as unknown as typeof fetch,
				logger: recorder().logger,
			}
		);
		expect(provider.configured).toBe(true);
		await provider.send(EMAIL);
		expect(calls[0]?.url).toBe("https://send.amajor.ai/api/v1/emails");
		const body = JSON.parse(String(calls[0]?.init.body));
		expect(body.from).toBe("Renown <no-reply@renown.tf>");
		expect(body.replyTo).toBe("support@titan.tf");
	});

	const READY = {
		EMAIL_ENABLED: "true",
		EMAIL_FROM: "Renown <no-reply@renown.tf>",
		EMAIL_REPLY_TO: "support@titan.tf",
		USESEND_API_KEY: KEY,
		USESEND_URL: "https://send.example.com",
	};

	test("the optional settings may be left out", () => {
		for (const change of [
			{},
			{ EMAIL_REPLY_TO: undefined, USESEND_URL: undefined },
			{ EMAIL_REPLY_TO: "", USESEND_URL: " " },
			{ EMAIL_FROM: "no-reply@renown.tf" },
		]) {
			const provider = emailProviderFromEnv({ ...READY, ...change });
			expect(provider.configured).toBe(true);
		}
	});

	const UNSET = Object.fromEntries(Object.keys(READY).map((k) => [k, ""]));
	const NOT_READY: [string, Record<string, string | undefined>][] = [
		["nothing set", UNSET],
		["no switch", { EMAIL_ENABLED: undefined }],
		["switch off", { EMAIL_ENABLED: "false" }],
		["switch is another word", { EMAIL_ENABLED: "1" }],
		["no key", { USESEND_API_KEY: undefined }],
		["empty key", { USESEND_API_KEY: " " }],
		["no sender", { EMAIL_FROM: undefined }],
		["sender without an address", { EMAIL_FROM: "Renown" }],
		["sender cut short", { EMAIL_FROM: "Renown <no-reply@renown.tf" }],
		["wrong reply address", { EMAIL_REPLY_TO: "support" }],
		["wrong origin", { USESEND_URL: "send.example.com" }],
		["origin without https", { USESEND_URL: "http://send.example.com" }],
	];

	test.each(NOT_READY)("mail stays off: %s", async (_name, change) => {
		let calls = 0;
		const provider = emailProviderFromEnv(
			{ ...READY, ...change },
			{
				fetch: (() => {
					calls += 1;
					return Promise.resolve(new Response("{}"));
				}) as unknown as typeof fetch,
				logger: recorder().logger,
			}
		);
		expect(provider.configured).toBe(false);
		expect(await provider.send(EMAIL)).toEqual({
			ok: false,
			reason: "not_configured",
		});
		expect(calls).toBe(0);
	});
});

describe("helpers", () => {
	test("retryAfterMs reads seconds and HTTP dates", () => {
		expect(retryAfterMs("3")).toBe(3000);
		expect(retryAfterMs(null)).toBeNull();
		expect(retryAfterMs("soon")).toBeNull();
		const now = Date.parse("2026-12-06T07:00:00Z");
		expect(retryAfterMs("Sun, 06 Dec 2026 07:00:04 GMT", now)).toBe(4000);
	});

	test("backoff grows with jitter and stays capped", () => {
		expect(backoffMs(1, null, () => 0)).toBe(500);
		expect(backoffMs(2, null, () => 1)).toBe(1500);
		expect(backoffMs(9, null, () => 1)).toBe(5000);
		expect(backoffMs(1, 60_000)).toBe(5000);
	});

	test("redactText masks addresses, links, codes and tokens", () => {
		const out = redactText(`to ${TO} code ${CODE} at ${LINK} with ${KEY}`);
		expect(out).toContain("[address]@simulator.amazonses.com");
		expect(out).not.toContain(CODE);
		expect(out).not.toContain(KEY);
		expect(out).not.toContain("https://");
	});

	test("placeholder detection", () => {
		expect(isPlaceholderAddress("steam-76561198000000001@renown.tf")).toBe(
			true
		);
		expect(isPlaceholderAddress("STEAM-1@RENOWN.TF ")).toBe(true);
		expect(isPlaceholderAddress("pete@renown.tf")).toBe(false);
		expect(isPlaceholderAddress(TO)).toBe(false);
	});
});
