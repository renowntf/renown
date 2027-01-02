// The mail Better Auth's hooks start: off without the mail settings, and
// never in the way of a sign-in. Nothing leaves this test: the provider's
// fetch is a recorder, and every address and key below is made up.

import { beforeEach, describe, expect, test } from "bun:test";
import { createEmailProvider } from "@renown/emails/send";
import { betterAuth } from "better-auth";
import { memoryAdapter } from "better-auth/adapters/memory";

import { PASSWORD, STEAM_ID, sessionCookieOf } from "./account-linking-harness";
import { accountMails } from "./account-mails";

// Loaded after the harness, which stands in for the settings: as a plain import
// it reads the real ones when this file happens to be the first to run.
const { steamOpenId } = await import("./steam-openid");

const WEB = "http://web.test";
const API = "http://renown.test/api/auth";
const EMAIL = "merc@example.com";
const NEW_PASSWORD = "a brand new password";
const API_LINK = /http:\/\/renown\.test\/api\/auth\/\S+/;

type Row = Record<string, unknown>;
const database: Record<"account" | "session" | "user" | "verification", Row[]> =
	{ account: [], session: [], user: [], verification: [] };

interface Sent {
	key: string;
	subject: string;
	text: string;
	to: string[];
}
const sent: Sent[] = [];
const lines: string[] = [];
let answers: (() => Promise<Response>)[] = [];

const log = (message: string, fields: Record<string, unknown>) => {
	lines.push(`${message} ${JSON.stringify(fields)}`);
};

function provider(apiKey: string | null) {
	return createEmailProvider({
		apiKey,
		fetch: ((_url: string, init: RequestInit) => {
			const body = JSON.parse(String(init.body)) as Omit<Sent, "key">;
			const headers = init.headers as Record<string, string>;
			sent.push({ ...body, key: headers["Idempotency-Key"] ?? "" });
			return (
				answers.shift() ?? (() => Promise.resolve(Response.json({ id: "1" })))
			)();
		}) as unknown as typeof fetch,
		from: "Renown <no-reply@renown.tf>",
		logger: { info: log, warn: log },
		sleep: () => Promise.resolve(),
	});
}

function authWith(apiKey: string | null) {
	const mails = accountMails(provider(apiKey), WEB);
	return betterAuth({
		baseURL: "http://renown.test",
		database: memoryAdapter(database),
		emailAndPassword: {
			enabled: true,
			...mails?.emailAndPassword,
			password: {
				hash: (password) => Promise.resolve(`test-hash:${password}`),
				verify: ({ hash, password }) =>
					Promise.resolve(hash === `test-hash:${password}`),
			},
		},
		emailVerification: mails?.emailVerification,
		plugins: [steamOpenId()],
		secret: "renown-test-secret-012345678901234567890123",
		trustedOrigins: [WEB],
	});
}

const mailing = authWith("us_example_key_not_real");
const silent = authWith(null);

function post(
	auth: typeof mailing,
	path: string,
	body: unknown,
	cookie?: string
) {
	return auth.handler(
		new Request(`${API}${path}`, {
			body: JSON.stringify(body),
			headers: {
				"content-type": "application/json",
				origin: WEB,
				...(cookie ? { cookie } : {}),
			},
			method: "POST",
		})
	);
}

async function signUp(auth: typeof mailing) {
	const response = await post(auth, "/sign-up/email", {
		email: EMAIL,
		name: "Example Merc",
		password: PASSWORD,
	});
	expect(response.status).toBe(200);
	return sessionCookieOf(response) ?? "";
}

/** Opens the one link of a mail; answers where it leads on the site. */
async function follow(mail: Sent | undefined) {
	const link = mail?.text.match(API_LINK)?.[0] ?? "";
	const response = await mailing.handler(new Request(link));
	return new URL(response.headers.get("location") ?? "http://nowhere.test");
}

beforeEach(() => {
	sent.length = 0;
	lines.length = 0;
	answers = [];
	for (const rows of Object.values(database)) {
		rows.length = 0;
	}
});

describe("without the mail settings", () => {
	test("there are no hooks, a sign-up works and nothing is sent", async () => {
		expect(accountMails(provider(null), WEB)).toBeNull();
		const cookie = await signUp(silent);
		expect(cookie).not.toBe("");
		const reset = await post(silent, "/request-password-reset", {
			email: EMAIL,
		});
		expect(reset.status).toBe(400);
		expect(sent).toHaveLength(0);
		expect(lines).toHaveLength(0);
	});
});

describe("confirming an address", () => {
	test("a sign-up gets one link, and pressing it confirms the address", async () => {
		await signUp(mailing);
		expect(sent).toHaveLength(1);
		expect(sent[0]?.to).toEqual([EMAIL]);
		expect(sent[0]?.subject).toBe("Confirm your email for Renown");
		expect(database.user[0]?.emailVerified).toBe(false);

		const back = await follow(sent[0]);
		expect(back.toString()).toBe(`${WEB}/account?confirmed=1`);
		expect(database.user[0]?.emailVerified).toBe(true);
	});

	test("an email added to a Steam account gets the same link", async () => {
		const cookie = await signUp(mailing);
		// The same account as Steam makes it: a made-up address, no password.
		Object.assign(database.user[0] ?? {}, {
			email: `steam-${STEAM_ID}@renown.tf`,
			emailVerified: true,
		});
		Object.assign(database.account[0] ?? {}, {
			accountId: STEAM_ID,
			password: null,
			providerId: "steam",
		});
		sent.length = 0;

		const added = await post(
			mailing,
			"/renown/add-email",
			{ email: "Real@Example.com", password: PASSWORD },
			cookie
		);
		expect(added.status).toBe(200);
		expect(sent.map((mail) => mail.to)).toEqual([["real@example.com"]]);
		await follow(sent[0]);
		expect(database.user[0]).toMatchObject({
			email: "real@example.com",
			emailVerified: true,
		});
	});
});

describe("a forgotten password", () => {
	test("the link leads to the site, the new password works, the old devices are out", async () => {
		const oldCookie = await signUp(mailing);
		sent.length = 0;
		const asked = await post(mailing, "/request-password-reset", {
			email: EMAIL,
		});
		expect(asked.status).toBe(200);
		expect(sent.map((mail) => mail.subject)).toEqual([
			"Reset your Renown password",
		]);

		const page = await follow(sent[0]);
		expect(page.origin + page.pathname).toBe(`${WEB}/login/reset`);
		const token = page.searchParams.get("token");
		const reset = await post(mailing, "/reset-password", {
			newPassword: NEW_PASSWORD,
			token,
		});
		expect(reset.status).toBe(200);
		expect(sent.map((mail) => mail.subject)).toEqual([
			"Reset your Renown password",
			"Your Renown password was changed",
		]);
		const session = await mailing.handler(
			new Request(`${API}/get-session`, { headers: { cookie: oldCookie } })
		);
		expect(await session.json()).toBeNull();
		for (const [password, status] of [
			[PASSWORD, 401],
			[NEW_PASSWORD, 200],
		] as const) {
			const answer = await post(mailing, "/sign-in/email", {
				email: EMAIL,
				password,
			});
			expect(answer.status).toBe(status);
		}

		const again = await post(mailing, "/reset-password", {
			newPassword: "one more password",
			token,
		});
		expect(again.status).toBe(400);
	});

	test("an unknown address gets the same answer and no mail; a made-up Steam address gets none", async () => {
		await signUp(mailing);
		Object.assign(database.user[0] ?? {}, {
			email: `steam-${STEAM_ID}@renown.tf`,
		});
		sent.length = 0;
		for (const email of ["who@example.com", `steam-${STEAM_ID}@renown.tf`]) {
			const answer = await post(mailing, "/request-password-reset", { email });
			expect(answer.status).toBe(200);
		}
		expect(sent).toHaveLength(0);
	});
});

describe("asking about somebody's address", () => {
	// One account each: confirmed, not confirmed, and made by Steam.
	const CONFIRMED = "confirmed@example.com";
	const UNCONFIRMED = "unconfirmed@example.com";
	const STEAM_ONLY = `steam-${STEAM_ID}@renown.tf`;
	const UNKNOWN = "who@example.com";
	const ASKED = [CONFIRMED, UNCONFIRMED, STEAM_ONLY, UNKNOWN];
	const MAILED = {
		"/request-password-reset": [CONFIRMED, UNCONFIRMED],
		"/send-verification-email": [UNCONFIRMED],
	};

	beforeEach(async () => {
		for (const email of [CONFIRMED, UNCONFIRMED, "steam@example.com"]) {
			const made = await post(mailing, "/sign-up/email", {
				email,
				name: "Example Merc",
				password: PASSWORD,
			});
			expect(made.status).toBe(200);
		}
		for (const row of database.user) {
			row.emailVerified = row.email !== UNCONFIRMED;
			if (row.email === "steam@example.com") {
				row.email = STEAM_ONLY;
			}
		}
		sent.length = 0;
	});

	/** All a stranger sees of an answer. */
	async function seen(path: string, email: string) {
		const response = await post(mailing, path, { email });
		return {
			body: await response.text(),
			cookies: response.headers.getSetCookie(),
			status: response.status,
			type: response.headers.get("content-type"),
		};
	}

	for (const [path, mailed] of Object.entries(MAILED)) {
		test(`${path} answers the same with an account or without`, async () => {
			const replies = await Promise.all(
				ASKED.map((email) => seen(path, email))
			);
			expect(replies[0]?.status).toBe(200);
			for (const reply of replies) {
				expect(reply).toEqual(replies[0]);
			}
			expect(sent.flatMap((mail) => mail.to).sort()).toEqual(mailed);
		});
	}
});

describe("a mail that fails", () => {
	test("never fails the sign-up, is tried again under one key, and is logged without the address", async () => {
		const down = () =>
			Promise.resolve(new Response(`no route to ${EMAIL}`, { status: 503 }));
		answers = [down, () => Promise.reject(new Error(`lost ${EMAIL}`)), down];
		expect(await signUp(mailing)).not.toBe("");
		await new Promise((done) => setTimeout(done, 5));

		expect(sent).toHaveLength(3);
		expect(new Set(sent.map((mail) => mail.key)).size).toBe(1);
		expect(sent[0]?.key).not.toBe("");
		const all = lines.join("\n");
		expect(all).toContain("verify-email");
		expect(all).toContain("example.com");
		expect(all).not.toContain(EMAIL);
		expect(all).not.toContain("token=");
	});
});
