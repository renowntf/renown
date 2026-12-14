import { beforeAll, beforeEach } from "bun:test";

import { discordKeyPair, signedHeaders } from "./test-helpers/discord-keys";
import { createFakeMongoClient } from "./test-helpers/fake-mongo";
import {
	createRequests,
	createTestEnv,
	mockRouteModules,
	TEST_ORIGIN,
	type TestSession,
} from "./test-helpers/route-app";

// The Discord route tests' shared setup: the app on a fake database, a Discord
// app key made for this run, signed interactions as Discord sends them, and
// the site's signed-in merc. Used by discord-interactions-routes.test.ts and
// discord-link-routes.test.ts.
// Example data only: the ids, names and secrets below are made up.

export const database = createFakeMongoClient();
export const appKey = discordKeyPair();
export const APP_ID = "100000000000000001";
export const testEnv = createTestEnv({
	BETTER_AUTH_SECRET: "example-test-secret-0123456789abcdef0123",
	DISCORD_APPLICATION_ID: APP_ID as string | undefined,
	DISCORD_PUBLIC_KEY: appKey.publicHex as string | undefined,
	STEAM_API_KEY: undefined as string | undefined,
});

let authSession: TestSession | null = null;

/** Signs a site user in, or out with null. */
export function setSession(value: TestSession | null): void {
	authSession = value;
}

function mockModules(): void {
	mockRouteModules({
		collection: (name) => database.collection(name),
		env: testEnv,
		session: () => authSession,
	});
}
mockModules();

const { default: app } = await import("./index");
export const { postJson, request } = createRequests(app);
// Loaded after the mocks too: these modules read the database at load.
export const { DISCORD_LINKS, LINK_CODES } = await import(
	"./discord/link-store"
);
export const { CODE_GONE, CODE_TAKEN, INVALID_CODE, NO_STEAM } = await import(
	"./routes/discord-link"
);

/** Made-up Steam ids: 7656119800000 and four digits. */
export function sid(n: number): string {
	return `7656119800000${String(n).padStart(4, "0")}`;
}

/** The site's mercs: each signed in with Steam, except `email`. */
export const ADA = {
	id: "discord-merc-ada",
	name: "Example Ada",
	steamId: sid(1),
};
export const BEA = {
	id: "discord-merc-bea",
	name: "Example Bea",
	steamId: sid(2),
};
export const EMAIL_ONLY = { id: "discord-merc-email", name: "Example Email" };

/** Discord users, as Discord names them in an interaction. */
export const ADA_DISCORD = {
	global_name: "Ada on Discord",
	id: "200000000000000001",
};
export const CID_DISCORD = {
	global_name: "Cid on Discord",
	id: "200000000000000003",
};

export function signIn(user: { id: string; name: string } | null): void {
	setSession(user ? { user: { id: user.id, name: user.name } } : null);
}

/** A slash command from a server member, as Discord posts it. */
export function command(
	name: string,
	user: { global_name: string; id: string },
	options: { name: string; type: number; value: string }[] = []
) {
	return {
		application_id: APP_ID,
		data: { id: "300000000000000001", name, options, type: 1 },
		guild_id: "400000000000000001",
		id: "500000000000000001",
		member: { user: { ...user, username: user.global_name.toLowerCase() } },
		token: "example-interaction-token",
		type: 2,
	};
}

/**
 * A press of a button under a /link answer, as Discord posts it. `owner` is
 * the Discord user whose /link made the message the button is on.
 */
export function press(
	customId: string,
	user: { global_name: string; id: string },
	owner: { id: string } = user
) {
	return {
		application_id: APP_ID,
		data: { component_type: 2, custom_id: customId },
		guild_id: "400000000000000001",
		id: "500000000000000002",
		member: { user: { ...user, username: user.global_name.toLowerCase() } },
		message: {
			id: "600000000000000001",
			interaction_metadata: { user: { id: owner.id } },
		},
		token: "example-interaction-token",
		type: 3,
	};
}

/** Posts a body to the interactions endpoint, signed as Discord signs it. */
export async function interact(
	payload: unknown,
	sign: { key?: typeof appKey.privateKey; secondsAgo?: number } = {}
): Promise<Response> {
	const body = JSON.stringify(payload);
	const timestamp = String(
		Math.floor(Date.now() / 1000) - (sign.secondsAgo ?? 0)
	);
	return await request("/api/discord/interactions", {
		body,
		headers: {
			"content-type": "application/json",
			...signedHeaders(sign.key ?? appKey.privateKey, body, timestamp),
		},
		method: "POST",
	});
}

/** A site request from the site's own page. */
export async function fromSite(
	path: string,
	method: "DELETE" | "GET" | "POST",
	body?: unknown
): Promise<Response> {
	return await request(path, {
		...(body === undefined ? {} : { body: JSON.stringify(body) }),
		headers: { "content-type": "application/json", origin: TEST_ORIGIN },
		method,
	});
}

/** Runs /link as a Discord user and answers the code on the page it gives. */
export async function startLink(user = ADA_DISCORD): Promise<string> {
	const answer = (await (await interact(command("link", user))).json()) as {
		data?: { components?: { components?: { url?: string }[] }[] };
	};
	const url = answer.data?.components?.[0]?.components?.[0]?.url ?? "";
	return new URL(url).hash.slice(1);
}

/** Presses Link on the site's page for a code, as the signed-in merc. */
export async function askLink(code: string): Promise<Response> {
	return await fromSite("/api/renown/discord/link", "POST", { code });
}

/**
 * A whole link: /link in Discord, Link on the site's page as `merc`, then
 * the Discord user's yes to that Steam account. Leaves `merc` signed in.
 */
export async function linkBoth(
	user: { global_name: string; id: string },
	merc: { id: string; name: string; steamId: string }
): Promise<void> {
	const code = await startLink(user);
	signIn(merc);
	const asked = await askLink(code);
	const yes = (await (
		await interact(press(`link:yes:${merc.steamId}`, user))
	).json()) as { type?: number };
	if (asked.status !== 200 || yes.type !== 7) {
		throw new Error("The example link did not go through");
	}
}

/** Points the app at this harness, turns the bot on, and resets the data. */
export function useDiscordRoutes(): void {
	beforeAll(mockModules);
	beforeEach(() => {
		database.clear();
		testEnv.DISCORD_APPLICATION_ID = APP_ID;
		testEnv.DISCORD_PUBLIC_KEY = appKey.publicHex;
		signIn(null);
		database.seed("account", [
			{ accountId: ADA.steamId, providerId: "steam", userId: ADA.id },
			{ accountId: BEA.steamId, providerId: "steam", userId: BEA.id },
		]);
	});
}
