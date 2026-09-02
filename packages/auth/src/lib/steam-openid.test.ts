import { afterEach, expect, mock, test } from "bun:test";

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
const { steamOpenId } = await import("./steam-openid");

const database = {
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
	database.account.length = 0;
	database.session.length = 0;
	database.user.length = 0;
	database.verification.length = 0;
});

test("completes a Steam callback and establishes a Better Auth session", async () => {
	globalThis.fetch = Object.assign(
		async (
			input: Parameters<typeof originalFetch>[0],
			init: Parameters<typeof originalFetch>[1]
		) => {
			const url = input instanceof Request ? input.url : String(input);
			if (url === "https://steamcommunity.com/openid/login") {
				return new Response("is_valid:true", { status: 200 });
			}
			return originalFetch(input, init);
		},
		{ preconnect: originalFetch.preconnect }
	);

	const start = await auth.handler(
		new Request("http://renown.test/api/auth/steam")
	);
	const location = start.headers.get("location");
	const stateCookie = start.headers.get("set-cookie")?.split(";", 1)[0];
	expect(start.status).toBe(302);
	expect(location).toBeTruthy();
	expect(stateCookie).toMatch(/^renown-steam-state=/);

	const returnTo = new URL(
		new URL(location ?? "").searchParams.get("openid.return_to") ?? ""
	);
	const state = returnTo.searchParams.get("state");
	const callback = new URL(returnTo);
	const values = {
		state,
		"openid.assoc_handle": "assoc",
		"openid.claimed_id":
			"https://steamcommunity.com/openid/id/76561198000000000",
		"openid.identity": "https://steamcommunity.com/openid/id/76561198000000000",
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

	expect(callbackResponse.status).toBe(302);
	expect(callbackResponse.headers.get("location")).toBe(
		"http://web.test/?steam=connected"
	);
	expect(sessionCookie).toBeTruthy();
	expect(database.account).toHaveLength(1);
	expect(database.session).toHaveLength(1);
	expect(database.user).toHaveLength(1);
	expect(database.user[0]?.email).toBe("steam-76561198000000000@renown.tf");

	const sessionResponse = await auth.handler(
		new Request("http://renown.test/api/auth/get-session", {
			headers: { cookie: sessionCookie ?? "" },
		})
	);
	const session = await sessionResponse.json();

	expect(sessionResponse.status).toBe(200);
	expect(session).toMatchObject({ user: { name: "Steam 000000" } });
});
