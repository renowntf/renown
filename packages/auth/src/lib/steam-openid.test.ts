import { afterEach, expect, mock, test } from "bun:test";

mock.module("@renown/db", () => ({ client: {} }));
const steamEnv: {
	BETTER_AUTH_URL: string;
	RENOWN_WEB_URL: string;
	STEAM_API_KEY: string | undefined;
} = {
	BETTER_AUTH_URL: "http://renown.test",
	RENOWN_WEB_URL: "http://web.test",
	STEAM_API_KEY: undefined,
};

mock.module("@renown/env/server", () => ({ env: steamEnv }));

const { betterAuth } = await import("better-auth");
const { memoryAdapter } = await import("better-auth/adapters/memory");
const { steamOpenId } = await import("./steam-openid");
const { verifySteamResponse } = await import("./steam-openid-verify");

// The memory adapter's tables; rows are whatever Better Auth writes.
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
	plugins: [steamOpenId()],
	secret: "renown-test-secret-012345678901234567890123",
});
const originalFetch = globalThis.fetch;

afterEach(() => {
	globalThis.fetch = originalFetch;
	steamEnv.STEAM_API_KEY = undefined;
	database.account.length = 0;
	database.session.length = 0;
	database.user.length = 0;
	database.verification.length = 0;
});

async function completeSteamCallback(
	steamId: string,
	cookie?: string,
	query = ""
) {
	const start = await auth.handler(
		new Request(`http://renown.test/api/auth/steam${query}`)
	);
	const location = start.headers.get("location");
	const stateCookie = start.headers.get("set-cookie")?.split(";", 1)[0];
	const returnTo = new URL(
		new URL(location ?? "").searchParams.get("openid.return_to") ?? ""
	);
	const callback = new URL(returnTo);
	const values = {
		state: returnTo.searchParams.get("state"),
		"openid.assoc_handle": "assoc",
		"openid.claimed_id": `https://steamcommunity.com/openid/id/${steamId}`,
		"openid.identity": `https://steamcommunity.com/openid/id/${steamId}`,
		"openid.mode": "id_res",
		"openid.ns": "http://specs.openid.net/auth/2.0",
		"openid.op_endpoint": "https://steamcommunity.com/openid/login",
		"openid.response_nonce": "nonce",
		"openid.return_to": returnTo.toString(),
		"openid.sig": "sig",
		"openid.signed":
			"op_endpoint,return_to,response_nonce,assoc_handle,signed,identity,claimed_id",
	};
	for (const [key, value] of Object.entries(values)) {
		callback.searchParams.set(key, String(value));
	}

	const replay = () =>
		auth.handler(
			new Request(callback.toString(), {
				headers: { cookie: cookie ?? stateCookie ?? "" },
			})
		);
	const callbackResponse = await replay();
	const sessionCookie = callbackResponse.headers
		.get("set-cookie")
		?.match(/(?:__Secure-)?better-auth\.session_token=[^;]+/)?.[0];

	return { callbackResponse, replay, sessionCookie, start };
}

function mockSteamRequests(
	profile?: {
		avatarfull: string;
		personaname: string;
		steamid: string;
	},
	communityProfile?: string
) {
	globalThis.fetch = Object.assign(
		async (input: Parameters<typeof originalFetch>[0]) => {
			const url = input instanceof Request ? input.url : String(input);
			if (url === "https://steamcommunity.com/openid/login") {
				return new Response("is_valid:true", { status: 200 });
			}
			if (url.startsWith("https://steamcommunity.com/profiles/")) {
				return communityProfile
					? new Response(communityProfile, {
							headers: { "content-type": "application/xml" },
							status: 200,
						})
					: new Response("profile unavailable", { status: 404 });
			}
			if (url.startsWith("https://api.steampowered.com/")) {
				return new Response(
					JSON.stringify({
						response: { players: profile ? [profile] : [] },
					}),
					{
						headers: { "content-type": "application/json" },
						status: 200,
					}
				);
			}
			return new Response("unexpected request", { status: 500 });
		},
		{ preconnect: originalFetch.preconnect }
	);
}

test("uses the public Steam profile when the Web API key is unavailable", async () => {
	const steamId = "76561198000000042";
	const avatar =
		"https://avatars.fastly.steamstatic.com/0000000000000000000000000000000000000042_full.jpg";
	mockSteamRequests(
		undefined,
		`<profile><steamID64>${steamId}</steamID64><steamID><![CDATA[Example Merc]]></steamID><avatarFull><![CDATA[${avatar}]]></avatarFull></profile>`
	);

	const { callbackResponse, sessionCookie } =
		await completeSteamCallback(steamId);

	expect(callbackResponse.status).toBe(302);
	expect(database.user[0]).toMatchObject({
		image: avatar,
		name: "Example Merc",
	});

	const sessionResponse = await auth.handler(
		new Request("http://renown.test/api/auth/get-session", {
			headers: { cookie: sessionCookie ?? "" },
		})
	);
	expect(await sessionResponse.json()).toMatchObject({
		user: { image: avatar, name: "Example Merc" },
	});
});

test("completes a Steam callback and establishes a Better Auth session", async () => {
	mockSteamRequests();

	const steamId = "76561198000000000";
	const { callbackResponse, sessionCookie, start } =
		await completeSteamCallback(steamId);
	const location = start.headers.get("location");
	expect(start.status).toBe(302);
	expect(location).toBeTruthy();
	expect(start.headers.get("set-cookie")).toMatch(/^renown-steam-state=/);

	expect(callbackResponse.status).toBe(302);
	expect(callbackResponse.headers.get("location")).toBe(
		"http://web.test/?steam=connected"
	);
	expect(sessionCookie).toBeTruthy();
	expect(database.account).toHaveLength(1);
	expect(database.session).toHaveLength(1);
	expect(database.user).toHaveLength(1);
	expect(database.user[0]?.email).toBe(`steam-${steamId}@renown.tf`);

	const sessionResponse = await auth.handler(
		new Request("http://renown.test/api/auth/get-session", {
			headers: { cookie: sessionCookie ?? "" },
		})
	);
	const session = await sessionResponse.json();

	expect(sessionResponse.status).toBe(200);
	expect(session).toMatchObject({ user: { name: "Steam 000000" } });
});

test("a sign-in from a run's report comes back to that report", async () => {
	mockSteamRequests();
	const landsOn = async (query: string) => {
		const { callbackResponse, sessionCookie } = await completeSteamCallback(
			"76561198000000000",
			undefined,
			query
		);
		expect(sessionCookie).toBeTruthy();
		return callbackResponse.headers.get("location");
	};
	expect(await landsOn("?run=mvm_decoy-1796000000")).toBe(
		"http://web.test/match?runId=mvm_decoy-1796000000"
	);
	// Anything but a run id still signs in, and is never followed.
	for (const bad of ["https://evil.test", "//evil.test", "a&next=b", ""]) {
		expect(await landsOn(`?run=${encodeURIComponent(bad)}`)).toBe(
			"http://web.test/?steam=connected"
		);
	}
});

test("refreshes a fallback Steam profile on a later sign-in", async () => {
	const steamId = "76561198000000042";
	mockSteamRequests();
	await completeSteamCallback(steamId);
	expect(database.user[0]).toMatchObject({
		name: "Steam 000042",
	});

	const profile = {
		avatarfull:
			"https://avatars.steamstatic.com/0000000000000000000000000000000000000042_full.jpg",
		personaname: "Example Merc",
		steamid: steamId,
	};
	steamEnv.STEAM_API_KEY = "A".repeat(32);
	mockSteamRequests(profile);
	const { callbackResponse, sessionCookie } =
		await completeSteamCallback(steamId);

	expect(callbackResponse.status).toBe(302);
	expect(database.user[0]).toMatchObject({
		image: profile.avatarfull,
		name: profile.personaname,
	});

	const sessionResponse = await auth.handler(
		new Request("http://renown.test/api/auth/get-session", {
			headers: { cookie: sessionCookie ?? "" },
		})
	);
	expect(await sessionResponse.json()).toMatchObject({
		user: { image: profile.avatarfull, name: profile.personaname },
	});
});

function steamQuery(steamId: string) {
	const claimed = `https://steamcommunity.com/openid/id/${steamId}`;
	return {
		"openid.assoc_handle": "assoc",
		"openid.claimed_id": claimed,
		"openid.identity": claimed,
		"openid.mode": "id_res",
		"openid.ns": "http://specs.openid.net/auth/2.0",
		"openid.op_endpoint": "https://steamcommunity.com/openid/login",
		"openid.response_nonce": "nonce",
		"openid.return_to": "http://renown.test/api/auth/steam/callback",
		"openid.sig": "sig",
		"openid.signed": "signed",
		state: "s".repeat(16),
	};
}

test("a Steam sign-in check that never answers ends in a 503 with plain words", async () => {
	globalThis.fetch = Object.assign(
		(_input: Parameters<typeof originalFetch>[0], init?: RequestInit) =>
			new Promise<Response>((_resolve, reject) => {
				init?.signal?.addEventListener("abort", () =>
					reject(init.signal?.reason)
				);
			}),
		{ preconnect: originalFetch.preconnect }
	);
	const failure = await verifySteamResponse(
		steamQuery("76561198000000001"),
		20
	).catch((error: unknown) => error);
	expect(failure).toMatchObject({
		body: {
			message:
				"Steam did not answer the sign-in check. Go back to Renown and sign in with Steam again.",
		},
		statusCode: 503,
	});
});

test("a Steam sign-in check that fails on the way ends in the same 503", async () => {
	globalThis.fetch = Object.assign(
		() => Promise.reject(new TypeError("fetch failed")),
		{ preconnect: originalFetch.preconnect }
	);
	const failure = await verifySteamResponse(
		steamQuery("76561198000000002")
	).catch((error: unknown) => error);
	expect(failure).toMatchObject({ statusCode: 503 });
});

test("Steam's answer still decides: a refusal stays a 401", async () => {
	globalThis.fetch = Object.assign(
		() => Promise.resolve(new Response("is_valid:false", { status: 200 })),
		{ preconnect: originalFetch.preconnect }
	);
	const failure = await verifySteamResponse(
		steamQuery("76561198000000003")
	).catch((error: unknown) => error);
	expect(failure).toMatchObject({ statusCode: 401 });
	mockSteamRequests();
	expect(await verifySteamResponse(steamQuery("76561198000000004"))).toBe(
		"76561198000000004"
	);
});

function steamCheckAnswers(answer: () => Promise<Response>) {
	globalThis.fetch = Object.assign(answer, {
		preconnect: originalFetch.preconnect,
	});
}

test("the same Steam answer twice in one browser still signs in", async () => {
	mockSteamRequests();
	const { callbackResponse, replay } =
		await completeSteamCallback("76561198000000010");
	expect(callbackResponse.status).toBe(302);
	const again = await replay();
	expect(again.status).toBe(302);
	expect(again.headers.get("location")).toBe(
		"http://web.test/?steam=connected"
	);
	expect(database.user).toHaveLength(1);
});

test("a Steam answer without this browser's state goes back to the account page", async () => {
	mockSteamRequests();
	const { callbackResponse } = await completeSteamCallback(
		"76561198000000011",
		"renown-steam-state=someone-else"
	);
	expect(callbackResponse.status).toBe(302);
	expect(callbackResponse.headers.get("location")).toBe(
		"http://web.test/account?steam=expired"
	);
	expect(database.session).toHaveLength(0);
});

test("Steam refusing the answer goes back to the account page", async () => {
	steamCheckAnswers(() =>
		Promise.resolve(new Response("is_valid:false", { status: 200 }))
	);
	const { callbackResponse } = await completeSteamCallback("76561198000000012");
	expect(callbackResponse.headers.get("location")).toBe(
		"http://web.test/account?steam=failed"
	);
	expect(database.session).toHaveLength(0);
});

test("Steam not answering goes back to the account page", async () => {
	steamCheckAnswers(() => Promise.reject(new TypeError("fetch failed")));
	const { callbackResponse } = await completeSteamCallback("76561198000000013");
	expect(callbackResponse.headers.get("location")).toBe(
		"http://web.test/account?steam=unreachable"
	);
});

test("an answer without Steam's sign-in fields goes back to the account page", async () => {
	for (const query of [
		"",
		"?openid.mode=cancel",
		`?state=${"s".repeat(16)}&openid.mode=cancel&openid.ns=http%3A%2F%2Fspecs.openid.net%2Fauth%2F2.0`,
	]) {
		const answer = await auth.handler(
			new Request(`http://renown.test/api/auth/steam/callback${query}`)
		);
		expect(answer.status).toBe(302);
		expect(answer.headers.get("location")).toBe(
			"http://web.test/account?steam=failed"
		);
	}
	expect(database.session).toHaveLength(0);
});
