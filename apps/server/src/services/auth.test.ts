import {
	afterEach,
	beforeEach,
	expect,
	mock,
	setSystemTime,
	test,
} from "bun:test";

const { betterAuth } = await import("better-auth");
const { memoryAdapter } = await import("better-auth/adapters/memory");

// The session a route reads, with the real Better Auth over a database in
// memory: reading it never renews the sign-in, /api/auth does. The whole
// process gets this `auth`, so the file runs in a process of its own
// (package.json, "test").

const START = Date.parse("2026-12-01T06:00:00.000Z");
/** Better Auth renews a sign-in of 7 days once it is a day old. */
const DAY = 24 * 60 * 60_000;
const SESSION_COOKIE = /^better-auth\.session_token=[^;]+/;

const database: Record<
	"account" | "session" | "user" | "verification",
	Record<string, unknown>[]
> = {
	account: [],
	session: [],
	user: [],
	verification: [],
};
const auth = betterAuth({
	baseURL: "http://renown.test",
	database: memoryAdapter(database),
	emailAndPassword: {
		enabled: true,
		// The real hash takes about a second.
		password: {
			hash: (password) => Promise.resolve(`test-hash:${password}`),
			verify: ({ hash, password }) =>
				Promise.resolve(hash === `test-hash:${password}`),
		},
	},
	secret: "renown-test-secret-012345678901234567890123",
});
mock.module("@renown/auth", () => ({ auth }));
const { readRequestSession } = await import("./auth");

beforeEach(() => {
	setSystemTime(new Date(START));
});

afterEach(() => {
	setSystemTime();
	for (const rows of Object.values(database)) {
		rows.length = 0;
	}
});

function sessionCookieOf(response: Response): string | undefined {
	return response.headers
		.getSetCookie()
		.map((cookie) => SESSION_COOKIE.exec(cookie)?.[0])
		.find((cookie) => cookie !== undefined);
}

async function signUp(): Promise<string> {
	const response = await auth.handler(
		new Request("http://renown.test/api/auth/sign-up/email", {
			body: JSON.stringify({
				email: "merc@example.com",
				name: "Example Scout",
				password: "correct horse battery",
			}),
			headers: {
				"content-type": "application/json",
				origin: "http://renown.test",
			},
			method: "POST",
		})
	);
	expect(response.status).toBe(200);
	return sessionCookieOf(response) ?? "";
}

function endOfSession(): number {
	return Number(database.session[0]?.expiresAt);
}

test("a route reads a sign-in and leaves its end as it is", async () => {
	const cookie = await signUp();
	setSystemTime(new Date(START + 2 * DAY));

	const session = await readRequestSession(new Headers({ cookie }));

	expect(session?.user.email).toBe("merc@example.com");
	expect(endOfSession()).toBe(START + 7 * DAY);
});

test("/api/auth renews it, in the database and in the browser", async () => {
	const cookie = await signUp();
	setSystemTime(new Date(START + 2 * DAY));
	await readRequestSession(new Headers({ cookie }));

	const response = await auth.handler(
		new Request("http://renown.test/api/auth/get-session", {
			headers: { cookie },
		})
	);

	expect(sessionCookieOf(response)).toBe(cookie);
	expect(endOfSession()).toBe(START + 9 * DAY);
});

test("a sign-in that ran out is a guest", async () => {
	const cookie = await signUp();
	setSystemTime(new Date(START + 8 * DAY));

	expect(await readRequestSession(new Headers({ cookie }))).toBeNull();
});
