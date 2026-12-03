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

async function completeSteamCallback(steamId: string) {
	const start = await auth.handler(
		new Request("http://renown.test/api/auth/steam")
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

	const callbackResponse = await auth.handler(
		new Request(callback.toString(), {
			headers: { cookie: stateCookie ?? "" },
		})
	);
	const sessionCookie = callbackResponse.headers
		.get("set-cookie")
		?.match(/(?:__Secure-)?better-auth\.session_token=[^;]+/)?.[0];

	return { callbackResponse, sessionCookie, start };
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
	const steamId = "76561198088419275";
	const avatar =
		"https://avatars.fastly.steamstatic.com/7d23c6bcb049740a882cdf4fe0968f1557030166_full.jpg";
	mockSteamRequests(
		undefined,
		`<profile><steamID64>${steamId}</steamID64><steamID><![CDATA[myst]]></steamID><avatarFull><![CDATA[${avatar}]]></avatarFull></profile>`
	);

	const { callbackResponse, sessionCookie } =
		await completeSteamCallback(steamId);

	expect(callbackResponse.status).toBe(302);
	expect(database.user[0]).toMatchObject({ image: avatar, name: "myst" });

	const sessionResponse = await auth.handler(
		new Request("http://renown.test/api/auth/get-session", {
			headers: { cookie: sessionCookie ?? "" },
		})
	);
	expect(await sessionResponse.json()).toMatchObject({
		user: { image: avatar, name: "myst" },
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

test("refreshes a fallback Steam profile on a later sign-in", async () => {
	const steamId = "76561198088419275";
	mockSteamRequests();
	await completeSteamCallback(steamId);
	expect(database.user[0]).toMatchObject({
		name: "Steam 419275",
	});

	const profile = {
		avatarfull:
			"https://avatars.steamstatic.com/7d23c6bcb049740a882cdf4fe0968f1557030166_full.jpg",
		personaname: "myst",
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
