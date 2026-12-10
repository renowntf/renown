import { afterEach, beforeEach, expect, mock, test } from "bun:test";

mock.module("@renown/db", () => ({ client: {} }));
mock.module("@renown/env/server", () => ({
	env: {
		BETTER_AUTH_URL: "http://renown.test",
		RENOWN_WEB_URL: "http://web.test",
		STEAM_API_KEY: undefined,
	},
}));

const { betterAuth } = await import("better-auth");
const { memoryAdapter } = await import("better-auth/adapters/memory");
const { admin } = await import("better-auth/plugins");
const { setAccountDataHandler } = await import("./account-join");
const { steamOpenId } = await import("./steam-openid");

const API = "http://renown.test/api/auth";
const PASSWORD = "correct horse battery";
const STEAM_ID = "76561198000000001";
const OTHER_STEAM_ID = "76561198000000002";

type Row = Record<string, unknown>;
const database: Record<"account" | "session" | "user" | "verification", Row[]> =
	{ account: [], session: [], user: [], verification: [] };
const auth = betterAuth({
	baseURL: "http://renown.test",
	database: memoryAdapter(database),
	emailAndPassword: {
		enabled: true,
		// The real hash takes about a second each; these tests make many.
		password: {
			hash: (password) => Promise.resolve(`test-hash:${password}`),
			verify: ({ hash, password }) =>
				Promise.resolve(hash === `test-hash:${password}`),
		},
	},
	plugins: [admin(), steamOpenId()],
	secret: "renown-test-secret-012345678901234567890123",
});
const originalFetch = globalThis.fetch;
const joins: { fromUserId: string; intoUserId: string; steamId: string }[] = [];
const steamLinks: { steamId: string; userId: string }[] = [];

beforeEach(() => {
	// Steam confirms every answer and has no public profile to read.
	globalThis.fetch = Object.assign(
		(input: Parameters<typeof originalFetch>[0]) => {
			const url = input instanceof Request ? input.url : String(input);
			return Promise.resolve(
				url === "https://steamcommunity.com/openid/login"
					? new Response("is_valid:true", { status: 200 })
					: new Response("unavailable", { status: 404 })
			);
		},
		{ preconnect: originalFetch.preconnect }
	);
	setAccountDataHandler({
		join: (input) => {
			joins.push(input);
			return Promise.resolve();
		},
		steamLinked: (input) => {
			steamLinks.push(input);
			return Promise.resolve();
		},
	});
});

afterEach(() => {
	globalThis.fetch = originalFetch;
	setAccountDataHandler(null);
	joins.length = 0;
	steamLinks.length = 0;
	for (const rows of Object.values(database)) {
		rows.length = 0;
	}
});

function sessionCookieOf(response: Response): string | undefined {
	return response.headers
		.getSetCookie()
		.map((cookie) => cookie.split(";", 1)[0] ?? "")
		.find((cookie) =>
			/^(?:__Secure-)?better-auth\.session_token=.+/.test(cookie)
		);
}

function post(path: string, body: unknown, cookie?: string) {
	return auth.handler(
		new Request(`${API}${path}`, {
			body: JSON.stringify(body),
			headers: {
				"content-type": "application/json",
				origin: "http://renown.test",
				...(cookie ? { cookie } : {}),
			},
			method: "POST",
		})
	);
}

async function signUp(email: string) {
	const response = await post("/sign-up/email", {
		email,
		name: "Recruit",
		password: PASSWORD,
	});
	expect(response.status).toBe(200);
	return sessionCookieOf(response) ?? "";
}

async function signInWithEmail(email: string, password = PASSWORD) {
	const response = await post("/sign-in/email", { email, password });
	return { cookie: sessionCookieOf(response), status: response.status };
}

async function userIdOf(cookie: string | undefined): Promise<string | null> {
	const response = await auth.handler(
		new Request(`${API}/get-session`, { headers: { cookie: cookie ?? "" } })
	);
	const session = (await response.json()) as { user?: { id?: string } } | null;
	return session?.user?.id ?? null;
}

/**
 * One trip to Steam and back. `startCookie` is the session that asks (with
 * `link`), `returnCookie` the session the browser has when Steam answers.
 */
async function steamTrip(
	steamId: string,
	options: { link?: boolean; returnCookie?: string; startCookie?: string } = {}
) {
	const start = await auth.handler(
		new Request(`${API}/steam${options.link ? "?link=1" : ""}`, {
			headers: { cookie: options.startCookie ?? "" },
		})
	);
	const location = start.headers.get("location") ?? "";
	if (!location.startsWith("https://steamcommunity.com/")) {
		return { location, sessionCookie: undefined };
	}
	const stateCookie = start.headers.get("set-cookie")?.split(";", 1)[0] ?? "";
	const returnTo = new URL(
		new URL(location).searchParams.get("openid.return_to") ?? ""
	);
	const callback = new URL(returnTo);
	const identity = `https://steamcommunity.com/openid/id/${steamId}`;
	for (const [key, value] of Object.entries({
		"openid.assoc_handle": "assoc",
		"openid.claimed_id": identity,
		"openid.identity": identity,
		"openid.mode": "id_res",
		"openid.ns": "http://specs.openid.net/auth/2.0",
		"openid.op_endpoint": "https://steamcommunity.com/openid/login",
		"openid.response_nonce": "nonce",
		"openid.return_to": returnTo.toString(),
		"openid.sig": "sig",
		"openid.signed":
			"op_endpoint,return_to,response_nonce,assoc_handle,signed,identity,claimed_id",
	})) {
		callback.searchParams.set(key, value);
	}
	const returnCookie = options.returnCookie ?? options.startCookie;
	const answer = await auth.handler(
		new Request(callback.toString(), {
			headers: {
				cookie: [stateCookie, returnCookie].filter(Boolean).join("; "),
			},
		})
	);
	return {
		location: answer.headers.get("location") ?? "",
		sessionCookie: sessionCookieOf(answer),
	};
}

function providersOf(userId: string | null): string[] {
	return database.account
		.filter((account) => account.userId === userId)
		.map((account) => String(account.providerId))
		.sort();
}

test("an email account connects Steam and then signs in either way", async () => {
	const emailCookie = await signUp("merc@example.com");
	const userId = await userIdOf(emailCookie);

	const linked = await steamTrip(STEAM_ID, {
		link: true,
		startCookie: emailCookie,
	});

	expect(linked.location).toBe("http://web.test/account?steam=connected");
	expect(database.user).toHaveLength(1);
	expect(providersOf(userId)).toEqual(["credential", "steam"]);
	expect(steamLinks).toEqual([{ steamId: STEAM_ID, userId: userId ?? "" }]);

	const bySteam = await steamTrip(STEAM_ID);
	expect(bySteam.location).toBe("http://web.test/?steam=connected");
	expect(await userIdOf(bySteam.sessionCookie)).toBe(userId);
	expect(database.user).toHaveLength(1);
	expect(database.user[0]?.email).toBe("merc@example.com");

	const again = await steamTrip(STEAM_ID, {
		link: true,
		startCookie: emailCookie,
	});
	expect(again.location).toBe("http://web.test/account?steam=already");
});

test("connecting a Steam ID that has its own account joins the two", async () => {
	const steamCookie = (await steamTrip(STEAM_ID)).sessionCookie;
	const steamUserId = await userIdOf(steamCookie);
	const emailCookie = await signUp("merc@example.com");
	const emailUserId = await userIdOf(emailCookie);
	expect(database.user).toHaveLength(2);

	const linked = await steamTrip(STEAM_ID, {
		link: true,
		startCookie: emailCookie,
	});

	expect(linked.location).toBe("http://web.test/account?steam=joined");
	expect(joins).toEqual([
		{
			fromUserId: emailUserId ?? "",
			intoUserId: steamUserId ?? "",
			steamId: STEAM_ID,
		},
	]);
	expect(database.user).toHaveLength(1);
	expect(database.user[0]).toMatchObject({
		email: "merc@example.com",
		id: steamUserId,
	});
	expect(providersOf(steamUserId)).toEqual(["credential", "steam"]);
	expect(providersOf(emailUserId)).toEqual([]);
	// The browser moves to the account that stays; the old session is gone.
	expect(await userIdOf(linked.sessionCookie)).toBe(steamUserId);
	expect(await userIdOf(emailCookie)).toBeNull();
	expect(await userIdOf(steamCookie)).toBe(steamUserId);

	const byEmail = await signInWithEmail("merc@example.com");
	expect(await userIdOf(byEmail.cookie)).toBe(steamUserId);
});

test("a Steam account adds an email and password of its own", async () => {
	const steamCookie = (await steamTrip(STEAM_ID)).sessionCookie;
	const steamUserId = await userIdOf(steamCookie);

	const added = await post(
		"/renown/add-email",
		{ email: "Merc@Example.com", password: PASSWORD },
		steamCookie
	);

	expect(added.status).toBe(200);
	expect(await added.json()).toEqual({
		email: "merc@example.com",
		joined: false,
	});
	expect(database.user[0]).toMatchObject({
		email: "merc@example.com",
		emailVerified: false,
	});
	expect(providersOf(steamUserId)).toEqual(["credential", "steam"]);
	const byEmail = await signInWithEmail("merc@example.com");
	expect(await userIdOf(byEmail.cookie)).toBe(steamUserId);

	const twice = await post(
		"/renown/add-email",
		{ email: "second@example.com", password: PASSWORD },
		steamCookie
	);
	expect(twice.status).toBe(409);
});

test("adding an email that has an account joins it only with its password", async () => {
	const emailCookie = await signUp("merc@example.com");
	const emailUserId = await userIdOf(emailCookie);
	const steamCookie = (await steamTrip(STEAM_ID)).sessionCookie;
	const steamUserId = await userIdOf(steamCookie);

	const guessed = await post(
		"/renown/add-email",
		{ email: "merc@example.com", password: "a wrong password" },
		steamCookie
	);
	expect(guessed.status).toBe(400);
	expect(joins).toHaveLength(0);
	expect(database.user).toHaveLength(2);
	expect(providersOf(steamUserId)).toEqual(["steam"]);
	expect(await userIdOf(emailCookie)).toBe(emailUserId);

	const proven = await post(
		"/renown/add-email",
		{ email: "merc@example.com", password: PASSWORD },
		steamCookie
	);
	expect(proven.status).toBe(200);
	expect(await proven.json()).toEqual({
		email: "merc@example.com",
		joined: true,
	});
	expect(joins).toEqual([
		{
			fromUserId: emailUserId ?? "",
			intoUserId: steamUserId ?? "",
			steamId: STEAM_ID,
		},
	]);
	expect(database.user).toHaveLength(1);
	expect(database.user[0]).toMatchObject({
		email: "merc@example.com",
		id: steamUserId,
	});
	expect(await userIdOf(emailCookie)).toBeNull();
	expect(await userIdOf(steamCookie)).toBe(steamUserId);
	const byEmail = await signInWithEmail("merc@example.com");
	expect(await userIdOf(byEmail.cookie)).toBe(steamUserId);
	const bySteam = await steamTrip(STEAM_ID);
	expect(await userIdOf(bySteam.sessionCookie)).toBe(steamUserId);
});

test("a join keeps the higher role", async () => {
	const emailCookie = await signUp("boss@example.com");
	const emailUserId = await userIdOf(emailCookie);
	const admins = database.user.find((user) => user.id === emailUserId);
	if (admins) {
		admins.role = "admin";
	}
	await steamTrip(STEAM_ID);

	const linked = await steamTrip(STEAM_ID, {
		link: true,
		startCookie: emailCookie,
	});

	expect(linked.location).toBe("http://web.test/account?steam=joined");
	expect(database.user).toHaveLength(1);
	expect(database.user[0]?.role).toBe("admin");
});

test("two accounts that each have Steam are never joined", async () => {
	// One merc has email and Steam, the other Steam only.
	const emailCookie = await signUp("merc@example.com");
	await steamTrip(OTHER_STEAM_ID, { link: true, startCookie: emailCookie });
	const steamCookie = (await steamTrip(STEAM_ID)).sessionCookie;

	const added = await post(
		"/renown/add-email",
		{ email: "merc@example.com", password: PASSWORD },
		steamCookie
	);
	expect(added.status).toBe(409);

	const linked = await steamTrip(STEAM_ID, {
		link: true,
		startCookie: emailCookie,
	});
	expect(linked.location).toBe("http://web.test/account?steam=other-steam");

	expect(joins).toHaveLength(0);
	expect(database.user).toHaveLength(2);
	expect(database.account).toHaveLength(3);
});

test("a Steam ID whose account has an email sign-in is not taken over", async () => {
	const steamCookie = (await steamTrip(STEAM_ID)).sessionCookie;
	const steamUserId = await userIdOf(steamCookie);
	await post(
		"/renown/add-email",
		{ email: "owner@example.com", password: PASSWORD },
		steamCookie
	);
	const emailCookie = await signUp("merc@example.com");

	const linked = await steamTrip(STEAM_ID, {
		link: true,
		startCookie: emailCookie,
	});

	expect(linked.location).toBe("http://web.test/account?steam=taken");
	expect(joins).toHaveLength(0);
	expect(database.user).toHaveLength(2);
	expect(providersOf(steamUserId)).toEqual(["credential", "steam"]);
});

test("a banned account is not joined", async () => {
	await steamTrip(STEAM_ID);
	const steamUser = database.user[0];
	if (steamUser) {
		steamUser.banned = true;
	}
	const emailCookie = await signUp("merc@example.com");

	const linked = await steamTrip(STEAM_ID, {
		link: true,
		startCookie: emailCookie,
	});

	expect(linked.location).toBe("http://web.test/account?steam=taken");
	expect(database.user).toHaveLength(2);
});

test("Steam connects only to the account that asked, while it is signed in", async () => {
	const emailCookie = await signUp("merc@example.com");
	const emailUserId = await userIdOf(emailCookie);
	const otherCookie = await signUp("other@example.com");
	const otherUserId = await userIdOf(otherCookie);

	const signedOut = await steamTrip(STEAM_ID, { link: true });
	expect(signedOut.location).toBe("http://web.test/login");

	const switched = await steamTrip(STEAM_ID, {
		link: true,
		returnCookie: otherCookie,
		startCookie: emailCookie,
	});
	expect(switched.location).toBe("http://web.test/account?steam=signin");

	const gone = await steamTrip(STEAM_ID, {
		link: true,
		returnCookie: "better-auth.session_token=forged",
		startCookie: emailCookie,
	});
	expect(gone.location).toBe("http://web.test/account?steam=signin");

	expect(providersOf(emailUserId)).toEqual(["credential"]);
	expect(providersOf(otherUserId)).toEqual(["credential"]);
	expect(database.user).toHaveLength(2);
});

test("accounts stay apart when the API cannot move their records", async () => {
	setAccountDataHandler(null);
	const emailCookie = await signUp("merc@example.com");
	const steamCookie = (await steamTrip(STEAM_ID)).sessionCookie;

	const added = await post(
		"/renown/add-email",
		{ email: "merc@example.com", password: PASSWORD },
		steamCookie
	);

	expect(added.status).toBe(503);
	expect(database.user).toHaveLength(2);
	expect(await userIdOf(emailCookie)).not.toBeNull();

	setAccountDataHandler({
		join: () => Promise.reject(new Error("database is down")),
		steamLinked: () => Promise.resolve(),
	});
	const failed = await post(
		"/renown/add-email",
		{ email: "merc@example.com", password: PASSWORD },
		steamCookie
	);
	expect(failed.status).toBe(500);
	expect(database.user).toHaveLength(2);
	expect((await signInWithEmail("merc@example.com")).status).toBe(200);
});

test("adding an email needs a session, a real address and a long enough password", async () => {
	const steamCookie = (await steamTrip(STEAM_ID)).sessionCookie;
	const body = { email: "merc@example.com", password: PASSWORD };

	expect((await post("/renown/add-email", body)).status).toBe(401);
	expect(
		(
			await post(
				"/renown/add-email",
				{ ...body, email: `steam-${OTHER_STEAM_ID}@renown.tf` },
				steamCookie
			)
		).status
	).toBe(400);
	expect(
		(
			await post(
				"/renown/add-email",
				{ ...body, password: "short" },
				steamCookie
			)
		).status
	).toBe(400);
	expect(
		(await post("/renown/add-email", { ...body, email: "nope" }, steamCookie))
			.status
	).toBe(400);
	expect(database.account).toHaveLength(1);
	expect(database.user[0]?.email).toBe(`steam-${STEAM_ID}@renown.tf`);
});

test("nobody signs up with the stand-in address of a Steam account", async () => {
	const response = await post("/sign-up/email", {
		email: `Steam-${STEAM_ID}@renown.tf`,
		name: "Impostor",
		password: PASSWORD,
	});

	expect(response.status).toBe(400);
	expect(database.user).toHaveLength(0);
});
