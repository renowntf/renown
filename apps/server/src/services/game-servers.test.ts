import { describe, expect, mock, test } from "bun:test";
import { Effect, ManagedRuntime } from "effect";

// Which bearer tokens the game server endpoints let in, also while the sync
// token is being changed. Example data only: every token is made up. This file
// runs in a process of its own, because it changes the shared env mock.

const FIRST = "example-sync-token-first-0123456789abcdef";
const SECOND = "example-sync-token-second-0123456789abcdef";
const WRONG = "example-sync-token-wrong-0123456789abcdef";

const env = {
	RENOWN_SYNC_SERVER_ID: "teufort-01" as string | undefined,
	RENOWN_SYNC_SERVER_IDS: "expeditions-01" as string | undefined,
	RENOWN_SYNC_TOKEN: FIRST as string | undefined,
	RENOWN_SYNC_TOKEN_PREVIOUS: undefined as string | undefined,
};
mock.module("@renown/env/server", () => ({ env }));

const { GameServers } = await import("./game-servers");

/** The check of an API started with these tokens. */
function apiWith(token: string | undefined, previous?: string) {
	env.RENOWN_SYNC_TOKEN = token;
	env.RENOWN_SYNC_TOKEN_PREVIOUS = previous;
	return ManagedRuntime.make(GameServers.layer).runSync(
		GameServers.use((servers) => Effect.succeed(servers))
	);
}

describe("the sync token of the game servers", () => {
	test("the first token is let in, with and without a second one", () => {
		expect(apiWith(FIRST).authorizes(`Bearer ${FIRST}`)).toBe(true);
		expect(apiWith(FIRST, SECOND).authorizes(`Bearer ${FIRST}`)).toBe(true);
	});

	test("the second token is let in while it is set", () => {
		expect(apiWith(FIRST, SECOND).authorizes(`Bearer ${SECOND}`)).toBe(true);
	});

	test("a wrong token is refused while two are accepted", () => {
		const servers = apiWith(FIRST, SECOND);
		for (const header of [
			undefined,
			"",
			"Bearer ",
			"Bearer undefined",
			`Bearer ${WRONG}`,
			`Bearer ${FIRST}${SECOND}`,
			FIRST,
			SECOND,
		]) {
			expect(servers.authorizes(header)).toBe(false);
		}
	});

	test("with no second token set, only the first one is let in", () => {
		const servers = apiWith(FIRST);
		expect(servers.authorizes(`Bearer ${FIRST}`)).toBe(true);
		for (const header of [
			`Bearer ${SECOND}`,
			"Bearer ",
			"Bearer undefined",
			undefined,
		]) {
			expect(servers.authorizes(header)).toBe(false);
		}
	});
});
