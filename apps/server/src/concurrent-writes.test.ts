import { beforeEach, describe, expect, test } from "bun:test";
import { Effect } from "effect";
import type { Db } from "mongodb";

import { ada, ben, cal, database, useChatRoutes } from "./chat-routes-harness";
import { DatabaseError } from "./errors";
import { interruptedDb } from "./test-helpers/interrupted-db";
import { addRow } from "./test-helpers/staff-session";

// Two writes at once, where the later one must not undo the other. Example
// data only: every merc, server and number is made up.

useChatRoutes();

// After the harness, which mocks what these load.
const { settleHeartbeat } = await import("./private-server-store");
const { dropWorkshopRunOn, settleWorkshopRun } = await import(
	"./workshop-run-store"
);
const { writeServerAccess } = await import("./server-access-store");
const { recordStatTotals, STAT_TOTALS } = await import("./stat-totals-store");
const { Database } = await import("./services/database");
const { saveTunables, TUNABLES_HISTORY_MAX } = await import("./tunables-store");

const db = database as unknown as Db;
const SERVER = "teufort-01";
const ACCESS = "renown_server_access";
const CLAIMS = "renown_private_servers";
const MINUTE = 60_000;
const at = (minutes: number) => new Date(Date.now() + minutes * MINUTE);

describe("An admin takes a server back during its heartbeat", () => {
	const staffList = { allow: [cal.steamId], private: true };
	const report = { map: "mvm_decoy", missionId: "", players: 0 };
	const byStaff = () => writeServerAccess(db, SERVER, staffList, at(1));
	const stored = () => database.documents(ACCESS);

	function seedAccess(owner: string, allow: string[]): void {
		database.seed(ACCESS, [
			{ _id: SERVER, allow, owner, private: true, updatedAt: at(-5) },
		]);
	}

	test("from a Pass holder whose list just changed", async () => {
		addRow("renown_pass", {
			_id: ada.steamId,
			endsAt: at(60 * 24),
			log: [],
			name: ada.name,
			source: "staff",
			startedAt: at(-60),
			updatedAt: at(-60),
		});
		addRow(CLAIMS, {
			_id: ada.steamId,
			allow: [ada.steamId, ben.steamId],
			closedAt: null,
			closingRun: null,
			label: "Example Missions 01",
			lastUsedAt: at(0),
			openedAt: at(-5),
			rev: 1,
			serverId: SERVER,
			toldAt: at(-5),
		});
		seedAccess(ada.steamId, [ada.steamId]);
		const between = interruptedDb(database, ACCESS, 1, async () => {
			await database.collection(CLAIMS).deleteOne({ _id: ada.steamId });
			await byStaff();
		});
		const answer = await settleHeartbeat(between, SERVER, report, at(0));
		expect(answer.access).toEqual(staffList);
		expect(stored()).toMatchObject([{ ...staffList, owner: null }]);
	});

	test("from a party's shared mission", async () => {
		const mercs = [ada.steamId, ben.steamId];
		const order = "abcdefghij01";
		addRow("renown_workshop_runs", {
			_id: SERVER,
			createdAt: at(0),
			ended: null,
			endedAt: null,
			expiresAt: null,
			fetchedAt: null,
			here: 0,
			label: "Example Missions 01",
			lastUsedAt: null,
			loadedAt: null,
			map: "mvm_decoy",
			mercs,
			missionId: "example-mission",
			open: true,
			order,
			toldAt: null,
			usedAt: null,
		});
		seedAccess(`workshop:${order}`, mercs);
		const between = interruptedDb(
			database,
			"renown_workshop_runs",
			1,
			async () => {
				await dropWorkshopRunOn(db, SERVER, at(0));
				await byStaff();
			}
		);
		const answer = await settleWorkshopRun(between, SERVER, report, at(0));
		expect(answer?.access).toEqual(staffList);
		expect(stored()).toMatchObject([{ ...staffList, owner: null }]);
	});
});

describe("Two servers report one merc's best", () => {
	test("the higher one stays, whoever writes last", async () => {
		const report = (on: Db, serverId: string, bestWave: number) =>
			recordStatTotals(on, {
				now: new Date(),
				previousStats: null,
				seasonNumber: 1,
				sequence: 1,
				serverId,
				stats: { bestWave, robotsKilled: 10 },
				steamId: ada.steamId,
			});
		const between = interruptedDb(database, STAT_TOTALS, 1, () =>
			report(db, "expeditions-01", 9)
		);
		await report(between, SERVER, 7);
		expect(database.documents(STAT_TOTALS)).toMatchObject([
			{
				career: { bestWave: 9, robotsKilled: 20 },
				seasons: { 1: { bestWave: 9 } },
			},
		]);
	});
});

describe("The history of the settings", () => {
	const CONFIG = "renown_game_config";
	const save = (on: Db, punchXp: number) =>
		Effect.runPromise(
			saveTunables(
				{ tunables: { dailyDuty: { punchXp } } },
				{ id: "example-admin", name: "Example admin" },
				new Date()
			).pipe(
				Effect.provideService(
					Database,
					Database.of({
						run: (query) =>
							Effect.tryPromise({
								catch: (cause) => new DatabaseError({ cause }),
								try: () => query(on),
							}),
					})
				)
			)
		);
	const history = () =>
		(database.documents(CONFIG)[0]?.tunablesHistory ?? []) as {
			new: unknown;
		}[];

	beforeEach(() => database.clear(CONFIG));

	test("keeps both of two saves at once", async () => {
		await save(
			interruptedDb(database, CONFIG, 1, () => save(db, 300)),
			250
		);
		expect(history().map((entry) => entry.new)).toEqual([300, 250]);
	});

	test("drops the oldest change when it is full", async () => {
		const old = Array.from({ length: TUNABLES_HISTORY_MAX }, (_, index) => ({
			new: index,
		}));
		database.seed(CONFIG, [{ _id: "current", tunablesHistory: old }]);
		await save(db, 250);
		expect(history()).toHaveLength(TUNABLES_HISTORY_MAX);
		expect(history()[0]?.new).toBe(1);
		expect(history().at(-1)?.new).toBe(250);
	});
});
