// The real API for the tear model tests (src/tear/*.tear.ts): the Hono app on
// its own MongoDB, which must be a local test instance, with Steam and every
// other outside service answered here. Run with TEAR_MONGO_URL set, e.g.
// TEAR_MONGO_URL=mongodb://127.0.0.1:27391 bun run test:tear
// Example data only: the Steam IDs and names in the models are made up.

import {
	localMongoUrl,
	runDatabasePrefix,
	TEAR_DB_PREFIX,
} from "./local-mongo";

const mongoUrl = localMongoUrl();
const databaseName = `${runDatabasePrefix()}${process.pid}`;

/** The game server token the models sign syncs with. */
export const SYNC_TOKEN = "tear-sync-token-0123456789abcdef0123";
export const ORIGIN = "http://renown.test";

const testEnv: Record<string, string> = {
	BETTER_AUTH_SECRET: "tear-better-auth-secret-0123456789abcdef",
	BETTER_AUTH_URL: ORIGIN,
	CORS_ORIGIN: ORIGIN,
	DATABASE_URL: `${mongoUrl}/${databaseName}`,
	NODE_ENV: "production",
	POLAR_ACCESS_TOKEN: "tear-polar-token",
	POLAR_SUCCESS_URL: `${ORIGIN}/store`,
	RENOWN_FLEET: "off",
	RENOWN_PLAY: "open",
	RENOWN_SYNC_SERVER_ID: "teufort-01",
	RENOWN_SYNC_SERVER_IDS: "expeditions-01",
	RENOWN_SYNC_TOKEN: SYNC_TOKEN,
	RENOWN_WEB_URL: ORIGIN,
};
for (const [key, value] of Object.entries(testEnv)) {
	process.env[key] = value;
}
for (const key of ["STEAM_API_KEY", "ALCHEMY_API_KEY", "USESEND_API_KEY"]) {
	delete process.env[key];
}

// Outside services: Steam answers with nothing known, anything else is
// refused, so no model ever reaches the network.
globalThis.fetch = (async (input: string | URL | Request) => {
	const url = new URL(
		typeof input === "string" || input instanceof URL ? input : input.url
	);
	if (
		url.hostname === "steampowered.com" ||
		url.hostname.endsWith(".steampowered.com")
	) {
		return Response.json({ response: { players: [] } });
	}
	return new Response("Not reachable in a tear model", { status: 503 });
}) as typeof fetch;

const { client } = await import("@renown/db");
const index = await import("../index");
await index.ensureStartupIndexes();

export const app = index.default;
export const db = client;

/** Empties every collection (indexes stay) and the API's caches. */
export async function freshDatabase(): Promise<void> {
	if (
		db.databaseName !== databaseName ||
		!db.databaseName.startsWith(TEAR_DB_PREFIX)
	) {
		throw new Error(
			`The tear models only empty their own database, not ${db.databaseName}`
		);
	}
	const collections = await db
		.listCollections({}, { nameOnly: true })
		.toArray();
	await Promise.all(
		collections.map((entry) => db.collection(entry.name).deleteMany({}))
	);
	index.invalidatePortalBootstrap();
}

/** One request to the API, answered with its status and JSON body. */
export async function call(
	method: "GET" | "POST" | "PUT" | "DELETE",
	path: string,
	body?: unknown,
	headers: Record<string, string> = {}
): Promise<{ status: number; data: Record<string, unknown> }> {
	const response = await app.request(
		new Request(`${ORIGIN}${path}`, {
			body: body === undefined ? undefined : JSON.stringify(body),
			headers: {
				...(body === undefined ? {} : { "content-type": "application/json" }),
				...headers,
			},
			method,
		})
	);
	const text = await response.text();
	let data: Record<string, unknown> = {};
	try {
		data = text ? (JSON.parse(text) as Record<string, unknown>) : {};
	} catch {
		data = { raw: text.slice(0, 200) };
	}
	return { data, status: response.status };
}

/** A game server's sync, signed with the test token. */
export function sync(payload: unknown) {
	return call("POST", "/api/renown/server-sync", payload, {
		authorization: `Bearer ${SYNC_TOKEN}`,
	});
}
