import {
	afterAll,
	beforeAll,
	beforeEach,
	describe,
	expect,
	spyOn,
	test,
} from "bun:test";

import {
	database,
	defaultPayload,
	defaultRun,
	findLeaderboardEntry,
	makePayload,
	postJson,
	resetRouteInvariants,
	syncToken,
	useRenownRoutes,
} from "./renown-routes-harness";
import type { RenownSyncPayload } from "./renown-sync-schema";
import { refusingDuplicateKeys } from "./test-helpers/collection-faults";

// The same sync sent twice, and syncs that arrive at once or late (#264):
// the inventory log, the run row and the records each keep it once.

useRenownRoutes();

/** The unique indexes a sync relies on (read-indexes.ts). */
const UNIQUE: Readonly<Record<string, readonly string[]>> = {
	renown_leaderboard_entries: ["mapId", "mode", "scope", "steamId"],
	renown_run_sessions: ["runId", "serverId", "steamId"],
	renown_server_progress: ["serverId", "steamId"],
};

const steamId = defaultPayload.steamId;
const SOLDIER = "class:freelance:soldier";
const PRIMARY = "weapon:mercenary:primary";

/** The status of one sync, sent `secondsAgo` by the game server's clock. */
async function sync(
	overrides: Partial<RenownSyncPayload>,
	secondsAgo = 0
): Promise<number> {
	const syncedAt = new Date(Date.now() - secondsAgo * 1000).toISOString();
	const response = await postJson(
		"/api/renown/server-sync",
		{ ...makePayload(overrides), syncedAt },
		{ authorization: `Bearer ${syncToken}` }
	);
	return response.status;
}

const holding = (tokens: Record<string, number>, sequence: number) => ({
	inventory: { equippedSpell: null, spellTokens: {}, tokens },
	sequence,
});

const runRow = (runId: string) =>
	database
		.documents("renown_run_sessions")
		.filter((entry) => entry.runId === runId);

describe("a sync sent twice, at once or late", () => {
	const plain = database.collection;
	const collections = spyOn(database, "collection");
	beforeAll(() => {
		collections.mockImplementation((name) => {
			const keys = UNIQUE[name];
			return keys
				? refusingDuplicateKeys(plain(name), keys, () =>
						database.documents(name)
					)
				: plain(name);
		});
	});
	beforeEach(resetRouteInvariants);
	afterAll(() => {
		collections.mockRestore();
	});

	test("the inventory log gets one line per change, none for the same counts", async () => {
		expect(await sync(holding({ [SOLDIER]: 2, [PRIMARY]: 1 }, 1))).toBe(202);
		const spent = holding({ [PRIMARY]: 1 }, 2);
		const twice = await Promise.all([sync(spent), sync(spent)]);
		expect(twice.sort()).toEqual([202, 409]);
		expect(await sync(spent)).toBe(409);
		// The same counts, and a plugin from before the field: no line.
		expect(await sync(holding({ [PRIMARY]: 1, [SOLDIER]: 0 }, 3))).toBe(202);
		expect(await sync({ sequence: 4 })).toBe(202);

		const lines = database.documents("renown_inventory_log");
		expect(lines).toHaveLength(2);
		expect(lines[0]).toMatchObject({
			_id: `${steamId}:teufort-01:1`,
			after: { tokens: { [PRIMARY]: 1, [SOLDIER]: 2 } },
			before: null,
		});
		expect(lines[1]).toMatchObject({
			_id: `${steamId}:teufort-01:2`,
			after: { tokens: { [PRIMARY]: 1 } },
			before: { tokens: { [PRIMARY]: 1, [SOLDIER]: 2 } },
			sequence: 2,
			serverId: "teufort-01",
			steamId,
		});
	});

	test("a late sync keeps its run once, and never goes over a newer report", async () => {
		const next = { ...defaultRun, runId: "run-next" };
		expect(await sync({ run: next, sequence: 5 }, 10)).toBe(202);

		// The end of the run before it arrives after, twice at once.
		const ended = {
			run: {
				...defaultRun,
				completed: true,
				durationSeconds: 480,
				runId: "run-ended",
				wave: 8,
			},
			sequence: 4,
			stats: { kills: 1 },
		};
		expect(await Promise.all([sync(ended, 20), sync(ended, 20)])).toEqual([
			409, 409,
		]);
		expect(await sync(ended, 20)).toBe(409);
		expect(runRow("run-ended")).toHaveLength(1);
		expect(runRow("run-ended")[0]).toMatchObject({ completed: true, wave: 8 });
		expect(findLeaderboardEntry("mission")).toMatchObject({ value: 480 });

		// An older report of a run changes nothing on its row.
		const older = { ...next, wave: 2, waveStars: [1, 1] };
		expect(await sync({ run: older, sequence: 3 }, 30)).toBe(409);
		expect(runRow("run-next")).toHaveLength(1);
		expect(runRow("run-next")[0]).toMatchObject({ wave: defaultRun.wave });
		// The rest of a late sync is still refused.
		expect(database.documents("renown_server_progress")).toEqual([
			expect.objectContaining({ sequence: 5, stats: defaultPayload.stats }),
		]);
	});

	test("two servers at once leave the best wave and the fastest run", async () => {
		const cleared = (durationSeconds: number, wave: number) => ({
			...defaultRun,
			completed: true,
			durationSeconds,
			wave,
		});
		const best = { run: cleared(300, 9), serverId: "teufort-01" };
		const worse = { run: cleared(600, 8), serverId: "expeditions-01" };
		expect(await Promise.all([sync(best), sync(worse)])).toEqual([202, 202]);
		const records = () =>
			["wave", "mission"].map((scope) =>
				database
					.documents("renown_leaderboard_entries")
					.filter((entry) => entry.scope === scope)
					.map((entry) => entry.value)
			);
		expect(records()).toEqual([[9], [300]]);

		// The best report again, and a worse one: the record's date stays.
		const setAt = findLeaderboardEntry("mission")?.updatedAt;
		expect(await sync(best)).toBe(409);
		expect(await sync({ ...worse, sequence: 2 })).toBe(202);
		expect(records()).toEqual([[9], [300]]);
		expect(findLeaderboardEntry("mission")?.updatedAt).toEqual(setAt);
	});
});
