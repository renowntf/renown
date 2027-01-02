import {
	afterAll,
	beforeEach,
	describe,
	expect,
	type Mock,
	spyOn,
	test,
} from "bun:test";
import { inspect } from "node:util";

import {
	ada,
	admin,
	advance,
	ben,
	cal,
	database,
	START,
	testEnv,
	useNotificationRoutes,
} from "../notifications-routes-harness";
import { readUnsubscribeToken } from "./unsubscribe-link";

const { runtime } = await import("../http");
const { monthlyMailRound, monthlyMailTuning } = await import("./monthly-mail");

useNotificationRoutes();

// Example data only. No test talks to a mail sender: `fetch` is a stand-in.

interface SentMail {
	body: {
		from: string;
		headers: Record<string, string>;
		html: string;
		subject: string;
		text: string;
		to: string[];
	};
	key: string | null;
}

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const DECEMBER = Date.parse("2026-12-01T06:00:00.000Z");
const CHOSEN = new Date("2026-11-10T00:00:00.000Z");
const realPauseMs = monthlyMailTuning.pauseMs;

let sent: SentMail[] = [];
let answer: () => Response = () => Response.json({ emailId: "example" });

function user(merc: { id: string; name: string }, fields = {}) {
	return {
		_id: merc.id,
		email: `${merc.id}@example.com`,
		emailVerified: true,
		name: merc.name,
		...fields,
	};
}

function chose(merc: { id: string }, fields = {}) {
	return { _id: merc.id, changedAt: CHOSEN, monthly: true, ...fields };
}

function round(): Promise<void> {
	return runtime.runPromise(monthlyMailRound());
}

function receivers(): string[] {
	return sent.flatMap((mail) => mail.body.to).sort();
}

beforeEach(() => {
	testEnv.EMAIL_ENABLED = "true";
	testEnv.EMAIL_FROM = "Renown <no-reply@example.com>";
	testEnv.USESEND_API_KEY = "example-key";
	testEnv.USESEND_URL = "https://mail.example.com";
	monthlyMailTuning.pauseMs = 0;
	sent = [];
	answer = () => Response.json({ emailId: "example" });
	globalThis.fetch = ((_url: string, init: RequestInit) => {
		sent.push({
			body: JSON.parse(String(init.body)),
			key: new Headers(init.headers).get("Idempotency-Key"),
		});
		return Promise.resolve(answer());
	}) as unknown as typeof fetch;
	database.seed("user", [user(ada), user(ben), user(cal), user(admin)]);
	advance(DECEMBER - START);
});

afterAll(() => {
	testEnv.EMAIL_ENABLED = undefined;
	testEnv.EMAIL_FROM = undefined;
	testEnv.USESEND_API_KEY = undefined;
	testEnv.USESEND_URL = undefined;
	monthlyMailTuning.pauseMs = realPauseMs;
});

describe("the monthly report", () => {
	test("goes to nobody while the mail settings are missing", async () => {
		database.seed("renown_mail_settings", [chose(ada)]);
		testEnv.EMAIL_ENABLED = undefined;
		await round();
		testEnv.EMAIL_ENABLED = "true";
		testEnv.USESEND_API_KEY = undefined;
		await round();
		testEnv.USESEND_API_KEY = "example-key";
		testEnv.EMAIL_FROM = undefined;
		await round();
		expect(sent).toEqual([]);
		// Nothing is marked, so it goes out once the settings are there.
		expect(database.documents("renown_monthly_mails")).toEqual([]);
	});

	test("goes only to those who turned it on", async () => {
		database.seed("renown_mail_settings", [
			chose(ada),
			chose(ben, { monthly: false }),
		]);
		await round();
		expect(receivers()).toEqual([`${ada.id}@example.com`]);
	});

	test("needs a confirmed address and a Steam account", async () => {
		database.seed("user", [
			user(ada, { emailVerified: false }),
			user(ben, { email: `steam-${ben.steamId}@renown.tf` }),
			user(cal, { banned: true }),
			user({ id: "no-steam", name: "Example Recruit" }),
		]);
		database.seed(
			"renown_mail_settings",
			[ada, ben, cal, { id: "no-steam" }].map((merc) => chose(merc))
		);
		await round();
		expect(sent).toEqual([]);
	});

	test("reaches an account whose ban has ended, not one still banned", async () => {
		database.seed("user", [
			user(ada, { banExpires: new Date(DECEMBER - HOUR), banned: true }),
			user(ben, { banExpires: new Date(DECEMBER + DAY), banned: true }),
		]);
		database.seed("renown_mail_settings", [chose(ada), chose(ben)]);
		await round();
		expect(receivers()).toEqual([`${ada.id}@example.com`]);
	});

	test("goes out once a month, after a restart and with two processes", async () => {
		database.seed("renown_mail_settings", [chose(ada), chose(ben)]);
		await Promise.all([round(), round()]);
		expect(receivers()).toEqual([
			`${ada.id}@example.com`,
			`${ben.id}@example.com`,
		]);
		for (let hours = 0; hours < 48; hours += 1) {
			advance(HOUR);
			await round();
		}
		expect(sent).toHaveLength(2);
		advance(31 * DAY);
		await round();
		expect(sent).toHaveLength(4);
		expect(new Set(sent.map((mail) => mail.key)).size).toBe(4);
	});

	test("goes out in the first week only", async () => {
		database.seed("renown_mail_settings", [chose(ada)]);
		advance(7 * DAY);
		await round();
		expect(sent).toEqual([]);
	});

	test("turned on after the month ended, the first one is the next", async () => {
		database.seed("renown_mail_settings", [
			chose(ada, { changedAt: new Date("2026-12-01T01:00:00.000Z") }),
		]);
		await round();
		expect(sent).toEqual([]);
	});

	test("reaches everyone, batch by batch", async () => {
		const mercs = Array.from({ length: 60 }, (_, index) => ({
			id: `reader-${String(index).padStart(2, "0")}`,
			name: "Example Reader",
			steamId: String(76_561_198_000_100_000n + BigInt(index)),
		}));
		database.seed(
			"user",
			mercs.map((merc) => user(merc))
		);
		database.seed(
			"renown_mail_settings",
			mercs.map((merc) => chose(merc))
		);
		database.seed(
			"account",
			mercs.map((merc) => ({
				accountId: merc.steamId,
				providerId: "steam",
				userId: merc.id,
			}))
		);
		await round();
		expect(new Set(receivers()).size).toBe(60);
		expect(sent).toHaveLength(60);
	});

	test("tells the month's own numbers", async () => {
		database.seed("renown_mail_settings", [chose(ada)]);
		const row = {
			completed: true,
			durationSeconds: 1200,
			map: "mvm_decoy",
			missionId: "example",
			robots: 321,
			steamId: ada.steamId,
			wave: 6,
		};
		database.seed("renown_run_sessions", [
			{ ...row, runId: "a", syncedAt: new Date("2026-11-30T23:00:00.000Z") },
			{ ...row, runId: "b", syncedAt: new Date("2026-12-01T00:00:00.000Z") },
			{
				...row,
				runId: "c",
				steamId: ben.steamId,
				syncedAt: new Date("2026-11-20T00:00:00.000Z"),
			},
		]);
		await round();
		expect(sent[0]?.body.subject).toBe(
			"Your November debrief: 1 mission cleared, 321 robots down"
		);
	});

	test("carries a link that turns it off, for people and for mail apps", async () => {
		database.seed("renown_mail_settings", [chose(ada)]);
		await round();
		const mail = sent[0]?.body;
		const header = mail?.headers["List-Unsubscribe"] ?? "";
		const url = new URL(header.slice(1, -1));
		expect(mail?.headers["List-Unsubscribe-Post"]).toBe(
			"List-Unsubscribe=One-Click"
		);
		expect(url.origin).toBe(testEnv.BETTER_AUTH_URL);
		expect(
			readUnsubscribeToken(
				testEnv.BETTER_AUTH_SECRET,
				url.searchParams.get("token") ?? ""
			)
		).toBe(ada.id);
		expect(mail?.text).toContain(`Unsubscribe: ${url}`);
	});

	test("one that failed is tried again later under the same key", async () => {
		database.seed("renown_mail_settings", [chose(ada)]);
		answer = () => new Response("bad request", { status: 400 });
		await round();
		advance(HOUR);
		await round();
		expect(sent).toHaveLength(1);
		answer = () => Response.json({ emailId: "example" });
		advance(4 * HOUR);
		await round();
		advance(5 * HOUR);
		await round();
		expect(sent).toHaveLength(2);
		expect(sent[1]?.key).toBe(sent[0]?.key ?? "");
	});

	test("is given up before the sender forgets the key", async () => {
		database.seed("renown_mail_settings", [chose(ada)]);
		answer = () => new Response("bad request", { status: 400 });
		for (let hours = 0; hours < 72; hours += 1) {
			await round();
			advance(HOUR);
		}
		const tries = sent.length;
		expect(tries).toBeGreaterThan(1);
		expect(tries).toBeLessThanOrEqual(5);
	});

	test("a sender that refuses us stops the round for everyone", async () => {
		database.seed("renown_mail_settings", [chose(ada), chose(ben)]);
		answer = () => new Response("wrong key", { status: 401 });
		await round();
		expect(sent).toHaveLength(1);
	});

	test("a wrong key costs nobody their report, however long it takes", async () => {
		database.seed("renown_mail_settings", [chose(ada), chose(ben)]);
		for (const status of [401, 403]) {
			answer = () => new Response("wrong key", { status });
			for (let hours = 0; hours < 15; hours += 1) {
				await round();
				advance(HOUR);
			}
			expect(database.documents("renown_monthly_mails")).toEqual([]);
		}
		sent = [];
		answer = () => Response.json({ emailId: "example" });
		for (let hours = 0; hours < 30; hours += 1) {
			await round();
			advance(HOUR);
		}
		expect(receivers()).toEqual([
			`${ada.id}@example.com`,
			`${ben.id}@example.com`,
		]);
	});

	test("one without a clear answer keeps its place", async () => {
		database.seed("renown_mail_settings", [chose(ada)]);
		answer = () =>
			new Response("busy", { headers: { "retry-after": "0" }, status: 503 });
		await round();
		expect(database.documents("renown_monthly_mails")).toHaveLength(1);
		sent = [];
		answer = () => Response.json({ emailId: "example" });
		advance(HOUR);
		await round();
		expect(sent).toEqual([]);
	});

	test("a wrong key does not start an earlier try afresh", async () => {
		database.seed("renown_mail_settings", [chose(ada)]);
		// Tried 5 hours ago without a clear answer: it may have arrived.
		const firstAt = new Date(DECEMBER - 5 * HOUR);
		database.seed("renown_monthly_mails", [
			{
				_id: `${ada.steamId}:2026-11`,
				firstAt,
				month: "2026-11",
				sentAt: null,
				steamId: ada.steamId,
				triedAt: firstAt,
			},
		]);
		answer = () => new Response("wrong key", { status: 401 });
		await round();
		expect(sent).toHaveLength(1);
		expect(database.documents("renown_monthly_mails")[0]?.firstAt).toEqual(
			firstAt
		);
		answer = () => Response.json({ emailId: "example" });
		advance(16 * HOUR);
		await round();
		expect(sent).toHaveLength(1);
	});

	test("no log line names an address", async () => {
		const lines: string[] = [];
		const spies: Mock<typeof console.log>[] = (
			["debug", "error", "info", "log", "warn"] as const
		).map((level) =>
			spyOn(console, level).mockImplementation((...parts: unknown[]) => {
				lines.push(parts.map((part) => inspect(part)).join(" "));
			})
		);
		try {
			database.seed("renown_mail_settings", [chose(ada), chose(ben)]);
			answer = () =>
				new Response(`cannot send to ${ada.id}@example.com`, { status: 400 });
			await round();
		} finally {
			for (const spy of spies) {
				spy.mockRestore();
			}
		}
		const log = lines.join("\n");
		expect(log).toContain("monthly-report");
		expect(log).not.toContain(`${ada.id}@`);
		expect(log).not.toContain(`${ben.id}@`);
	});
});
