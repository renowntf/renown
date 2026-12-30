import { afterAll, beforeEach, describe, expect, mock, test } from "bun:test";
import { Effect } from "effect";

// Example data only: the mercs and names below are made up.

const realFetch = globalThis.fetch;
const testEnv = {
	ALCHEMY_API_KEY: undefined as string | undefined,
	ALCHEMY_API_URL: undefined as string | undefined,
	CORS_ORIGIN: "http://localhost:3000",
	RENOWN_FLEET: "off",
	RENOWN_FLEET_DAILY_WAKES: 60,
	RENOWN_FLEET_SERVERS: undefined as string | undefined,
	RENOWN_PLAY: "open" as "closed" | "open",
	RENOWN_SYNC_SERVER_ID: "teufort-01",
	RENOWN_SYNC_SERVER_IDS: "expeditions-01",
	RENOWN_SYNC_TOKEN: "renown-test-sync-token-012345678901234567890123",
	RENOWN_WEB_SPELL_PURCHASES: "off",
	RENOWN_WEB_URL: "http://localhost:3000",
	STEAM_API_KEY: "0123456789abcdef0123456789abcdef" as string | undefined,
};
mock.module("@renown/env/server", () => ({ env: testEnv }));

const { forgetSteamFriends, readBoardSummaries } = await import(
	"./steam-friends"
);
const { withSteamNames } = await import("./steam-names");
const { nameGauntletBoard } = await import("./gauntlet-board-store");

const ada = "76561198000009001";
const bea = "76561198000009002";

let steamCalls = 0;

/** Steam knows Ada's name, not Bea's. */
function fakeSteam(input: string | URL | Request): Promise<Response> {
	steamCalls += 1;
	const ids = (new URL(String(input)).searchParams.get("steamids") ?? "").split(
		","
	);
	return Promise.resolve(
		Response.json({
			response: {
				players: ids
					.filter((steamid) => steamid === ada)
					.map((steamid) => ({ personaname: "Ada Lovelace", steamid })),
			},
		})
	);
}

beforeEach(() => {
	forgetSteamFriends();
	steamCalls = 0;
	testEnv.STEAM_API_KEY = "0123456789abcdef0123456789abcdef";
	globalThis.fetch = fakeSteam as typeof fetch;
});

afterAll(() => {
	globalThis.fetch = realFetch;
});

const rows = [
	{ displayName: "Steam 009001", steamId: ada, value: 3 },
	{ displayName: "Steam 009002", steamId: bea, value: 2 },
	{ displayName: "Gray Mann", value: 1 },
];

describe("Steam names on public rows", () => {
	test("a merc Steam knows shows their Steam name; the rest keep theirs", async () => {
		const named = await Effect.runPromise(withSteamNames(rows));
		expect(named.map((row) => row.displayName)).toEqual([
			"Ada Lovelace",
			"Steam 009002",
			"Gray Mann",
		]);
		// Every other field stays as it was.
		expect(named.map((row) => row.value)).toEqual([3, 2, 1]);
		expect(steamCalls).toBe(1);
	});

	test("Steam down or no Steam key keeps every name", async () => {
		globalThis.fetch = (() =>
			Promise.reject(new Error("Steam is down"))) as unknown as typeof fetch;
		const down = await Effect.runPromise(withSteamNames(rows));
		expect(down.map((row) => row.displayName)).toEqual([
			"Steam 009001",
			"Steam 009002",
			"Gray Mann",
		]);
		testEnv.STEAM_API_KEY = undefined;
		globalThis.fetch = fakeSteam as typeof fetch;
		const keyless = await Effect.runPromise(withSteamNames(rows));
		expect(keyless[0]?.displayName).toBe("Steam 009001");
		expect(steamCalls).toBe(0);
	});

	test("a name known for a while does not wait for Steam again", async () => {
		const now = Date.now();
		await readBoardSummaries([ada, bea], now);
		expect(steamCalls).toBe(1);
		// Steam has said nothing about Bea: not asked again at once.
		await readBoardSummaries([ada, bea], now + 60_000);
		expect(steamCalls).toBe(1);
		// Steam does not answer now: the board still has the name.
		globalThis.fetch = (() => {
			steamCalls += 1;
			return new Promise(() => undefined);
		}) as unknown as typeof fetch;
		const later = await readBoardSummaries([ada], now + 600_000);
		expect(later.get(ada)?.displayName).toBe("Ada Lovelace");
		expect(steamCalls).toBe(2);
		// One read behind the board at a time.
		await readBoardSummaries([ada], now + 600_000);
		expect(steamCalls).toBe(2);
	});

	test("the Gauntlet board names its squads on both lists", async () => {
		const run = {
			at: "2026-12-02T12:00:00.000Z",
			depth: 5,
			key: "teufort-01:run-1",
			map: "mvm_decoy",
			seconds: 450,
			seed: null,
			squad: [
				{ classId: "medic", displayName: "Steam 009001", steamId: ada },
				{ classId: null, displayName: "Steam 009002", steamId: bea },
			],
			stars: 1,
		};
		const board = await Effect.runPromise(
			nameGauntletBoard({
				allTime: [run],
				dayKey: "week-2969",
				seed: null,
				today: [run],
			})
		);
		for (const [named] of [board.today, board.allTime]) {
			expect(named?.squad.map((merc) => merc.displayName)).toEqual([
				"Ada Lovelace",
				"Steam 009002",
			]);
		}
		expect(board.today[0]?.depth).toBe(5);
		expect(steamCalls).toBe(1);
	});

	test("rows without a Steam ID ask Steam nothing", async () => {
		const named = await Effect.runPromise(
			withSteamNames([{ displayName: "Gray Mann" }])
		);
		expect(named).toEqual([{ displayName: "Gray Mann" }]);
		expect(steamCalls).toBe(0);
	});

	test("more mercs than one Steam call answers for are asked in batches", async () => {
		const many = Array.from({ length: 150 }, (_, index) => ({
			displayName: `Steam ${index}`,
			steamId: `76561198000${String(100_000 + index)}`,
		}));
		const named = await Effect.runPromise(
			withSteamNames([...many, { displayName: "Steam 009001", steamId: ada }])
		);
		expect(named.at(-1)?.displayName).toBe("Ada Lovelace");
		expect(steamCalls).toBe(2);
	});
});
