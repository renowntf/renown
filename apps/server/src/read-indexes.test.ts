import { expect, test } from "bun:test";
import { Effect } from "effect";

import { createFakeMongoClient } from "./test-helpers/fake-mongo";
import { createTestEnv, mockRouteModules } from "./test-helpers/route-app";

// The reads every visitor or every signed-in request makes have an index with
// their keys in the order the read needs them. The fake database keeps no
// indexes, so this looks at the ones the API asks for at start.

const database = createFakeMongoClient();
mockRouteModules({
	collection: (name) => database.collection(name),
	env: createTestEnv(),
	session: () => null,
});

const { ensureAccountIndexes } = await import("./account-indexes");
const { ensureReadIndexes } = await import("./read-indexes");
const { Database } = await import("./services/database");

/** The indexes made, as "collection key:direction key:direction". */
async function madeIndexes(): Promise<string[]> {
	const made: string[] = [];
	const db = {
		collection: (name: string) => ({
			...database.collection(name),
			createIndex: async (keys: Record<string, number>) => {
				const order = Object.entries(keys).map((key) => key.join(":"));
				made.push([name, ...order].join(" "));
				return "";
			},
		}),
	};
	await Effect.runPromise(
		Effect.all([ensureAccountIndexes, ensureReadIndexes]).pipe(
			Effect.provideService(
				Database,
				Database.of({
					run: (query) =>
						Effect.promise(() =>
							query(db as unknown as Parameters<typeof query>[0])
						),
				})
			)
		)
	);
	return made;
}

test("a signed-in request finds its session and Steam account by index", async () => {
	const made = await madeIndexes();
	expect(made).toContain("session token:1");
	expect(made).toContain("account userId:1 providerId:1");
});

test("the live matches and the servers' heartbeats have theirs from the start", async () => {
	const made = await madeIndexes();
	expect(made).toContain("renown_live_matches steamIds:1 syncedAt:-1");
	expect(made).toContain("renown_live_matches expiresAt:1");
	expect(made).toContain("renown_server_heartbeats serverId:1");
});

test("kept Steam names expire by index", async () => {
	expect(await madeIndexes()).toContain("renown_steam_names at:1");
});

test("every ranked board has an index in its own order", async () => {
	const made = await madeIndexes();
	// The highest value first, and on the Mission board the lowest time; the
	// older record wins a tie on both.
	expect(made).toContain(
		"renown_leaderboard_entries scope:1 value:-1 updatedAt:1"
	);
	expect(made).toContain(
		"renown_leaderboard_entries scope:1 value:1 updatedAt:1"
	);
});
