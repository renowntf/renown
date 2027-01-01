import { afterAll, beforeEach, describe, expect, test } from "bun:test";

import {
	activityResponseSchema,
	database,
	defaultPayload,
	realFetch,
	request,
	resetRouteInvariants,
	setSession,
	testEnv,
	useRenownRoutes,
} from "./renown-routes-harness";

// The live server list and the match report show Steam names, and neither
// waits for Steam for a name it knows. Example data only.

useRenownRoutes();

// After the harness has mocked the env module.
const { forgetSteamFriends, readBoardSummaries } = await import(
	"./steam-friends"
);
const { setSteamNameStore } = await import("./steam-name-store");

const ada = defaultPayload.steamId;
const bea = "76561198000009002";
const NAMES: Record<string, string> = {
	[ada]: "Ada Lovelace",
	[bea]: "Bea Example",
};
const RUN = "mvm_rottenburg-1764670000";

let steamCalls = 0;

function steamIs(answer: (ids: string[]) => Promise<Response>): void {
	globalThis.fetch = ((input: string | URL | Request) => {
		steamCalls += 1;
		const ids = new URL(String(input)).searchParams.get("steamids") ?? "";
		return answer(ids.split(","));
	}) as typeof fetch;
}

const steamAnswers = () =>
	steamIs((ids) =>
		Promise.resolve(
			Response.json({
				response: {
					players: ids.map((steamid) => ({
						personaname: NAMES[steamid],
						steamid,
					})),
				},
			})
		)
	);
const steamHangs = () => steamIs(() => new Promise(() => undefined));
const steamFails = () =>
	steamIs(() => Promise.reject(new Error("Steam is down")));

/** Both names were read ten minutes ago, and Steam hangs since. */
async function namesReadBefore(): Promise<void> {
	await readBoardSummaries([ada, bea], Date.now() - 600_000);
	steamHangs();
	steamCalls = 0;
}

beforeEach(() => {
	resetRouteInvariants();
	forgetSteamFriends();
	setSteamNameStore(null);
	Object.assign(testEnv, { STEAM_API_KEY: "test-steam-key" });
	steamAnswers();
	steamCalls = 0;
});

afterAll(() => {
	globalThis.fetch = realFetch;
	forgetSteamFriends();
	setSteamNameStore(null);
	Object.assign(testEnv, { STEAM_API_KEY: undefined });
});

describe("Steam names on the live server list", () => {
	beforeEach(() => {
		database.seed("renown_server_progress", [
			{
				map: "mvm_rottenburg",
				mode: "rift",
				serverId: "missions-01",
				steamId: ada,
				syncedAt: new Date(),
			},
		]);
	});

	async function listedNames() {
		const response = await request("/api/renown/activity");
		expect(response.status).toBe(200);
		const { servers } = activityResponseSchema.parse(await response.json());
		return servers.flatMap((server) =>
			server.members.map((member) => member.displayName)
		);
	}

	test("a name read a while ago shows while Steam hangs", async () => {
		await namesReadBefore();
		expect(await listedNames()).toEqual(["Ada Lovelace"]);
		// It is asked for again behind the list, once.
		expect(await listedNames()).toEqual(["Ada Lovelace"]);
		expect(steamCalls).toBe(1);
	});

	test("the next list does not ask Steam again right after a failure", async () => {
		steamFails();
		const standIn = `Steam ${ada.slice(-6)}`;
		expect(await listedNames()).toEqual([standIn]);
		expect(await listedNames()).toEqual([standIn]);
		expect(steamCalls).toBe(1);
	});
});

describe("Steam names on the match report", () => {
	function seedRun(fields: Record<string, unknown> = {}): void {
		database.seed(
			"renown_run_sessions",
			[ada, bea].map((steamId) => ({
				completed: true,
				map: "mvm_rottenburg",
				missionId: "mvm-rottenburg-mission-1",
				mode: "rift",
				runId: RUN,
				serverId: "teufort-01",
				steamId,
				syncedAt: new Date(),
				...fields,
			}))
		);
	}

	beforeEach(() => {
		database.seed("account", [
			{ accountId: ada, providerId: "steam", userId: "merc-1" },
		]);
		setSession({ user: { id: "merc-1", name: "Ada" } });
	});

	async function mateName() {
		const response = await request(`/api/renown/match?runId=${RUN}`);
		expect(response.status).toBe(200);
		const { squad } = (await response.json()) as {
			squad: { displayName: string; playerId: string }[];
		};
		return squad.find((merc) => merc.playerId === bea)?.displayName;
	}

	test("a name read a while ago shows while Steam hangs", async () => {
		seedRun();
		await namesReadBefore();
		expect(await mateName()).toBe("Bea Example");
	});

	test("the names of a private run are not kept", async () => {
		const kept: string[] = [];
		setSteamNameStore({
			read: async () => [],
			save: async (names) => {
				kept.push(...names.map((name) => name._id));
			},
		});
		seedRun({ private: true });
		expect(await mateName()).toBe("Bea Example");
		expect(kept).toEqual([]);
	});
});
