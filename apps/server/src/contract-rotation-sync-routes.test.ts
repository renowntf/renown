import { describe, expect, test } from "bun:test";
import {
	CONTRACT_ROTATION_DAILY_BARS,
	CONTRACT_ROTATION_STAR_ID,
	CONTRACT_ROTATION_STAR_REWARD,
	CONTRACT_ROTATION_STAT_KEYS,
	rotationPeriodKey,
} from "@renown/game-data";
import type { Db } from "mongodb";

import {
	boardOn,
	dayWhere,
	expectSiteShape,
	payouts,
	walletBars,
} from "./contract-rotation-fixtures";
import {
	accepted,
	clock,
	countRotationSync,
	database,
	DAY,
	merc,
	MONDAY_NOON,
	rotation,
	setClock,
	setSession,
	sync,
	useContractRotationRoutes,
} from "./contract-rotation-routes-harness";
import { crash, interruptedDb } from "./test-helpers/interrupted-db";

// Contract rotation through the API: progress and payouts from game server syncs.

useContractRotationRoutes();

/** This week's operations at their goal but not finished yet, and a stat no
 *  order of today counts. */
function seedFinishedWeek() {
	const weekKey = rotationPeriodKey("weekly", clock);
	const operations = boardOn("weekly", clock);
	const daily = new Set(boardOn("daily", clock).map((order) => order.statKey));
	const quiet = CONTRACT_ROTATION_STAT_KEYS.find((key) => !daily.has(key));
	if (!quiet) {
		throw new Error("Every stat is on today's orders");
	}
	database.seed("renown_contract_rotation", [
		{
			_id: `${merc.steamId}:weekly:${weekKey}`,
			board: operations.map((operation) => operation.id),
			completedAt: {},
			createdAt: new Date(clock),
			freeRerollUsed: false,
			kind: "weekly",
			periodKey: weekKey,
			progress: Object.fromEntries(
				operations.map((operation) => [operation.id, operation.goal])
			),
			rerolls: 0,
			starAt: null,
			steamId: merc.steamId,
			swaps: [],
			updatedAt: new Date(clock),
		},
	]);
	return { operations, quiet };
}

describe("Progress from syncs", () => {
	test("the first sync from a server only sets the mark; the next counts what grew", async () => {
		setClock(
			dayWhere((orders) => orders.some((order) => order.scope === "any"))
		);
		const order = boardOn("daily", clock).find(
			(entry) => entry.scope === "any"
		);
		if (!order) {
			throw new Error("No order for anywhere");
		}
		const first = await accepted({ stats: { [order.statKey]: 40 } });
		expect(first.contractXp).toEqual([]);
		expect(first.rotation?.daily.contracts.map((entry) => entry.id)).toEqual(
			boardOn("daily", clock).map((entry) => entry.id)
		);
		const part = Math.max(1, order.goal - 1);
		const second = await accepted({ stats: { [order.statKey]: 40 + part } });
		const shown = second.rotation?.daily.contracts.find(
			(entry) => entry.id === order.id
		);
		expect(shown?.progress).toBe(Math.min(part, order.goal));
		expect(second.rotation?.daily.resetsAt).toBe(
			Math.floor(Date.parse("2026-12-01T00:00:00.000Z") / 1000) +
				Math.round((clock - MONDAY_NOON) / DAY) * 86_400
		);
		setSession({ user: merc });
		const board = await rotation();
		expect(
			board.daily.contracts.find((entry) => entry.id === order.id)?.progress
		).toBe(Math.min(part, order.goal));
		expectSiteShape(board, clock);
	});

	test("a finished order pays its XP and bars once, to the server that finished it", async () => {
		setClock(
			dayWhere((orders) => orders.some((order) => order.scope === "any"))
		);
		const order = boardOn("daily", clock).find(
			(entry) => entry.scope === "any"
		);
		if (!order) {
			throw new Error("No order for anywhere");
		}
		await accepted({ stats: { [order.statKey]: 0 } });
		const done = await accepted({ stats: { [order.statKey]: order.goal } });
		expect(done.contractXp).toEqual([
			{
				bars: CONTRACT_ROTATION_DAILY_BARS,
				id: order.id,
				kind: "daily",
				period: `day-${rotationPeriodKey("daily", clock)}`,
				title: order.title,
				xp: order.reward.xp,
			},
		]);
		expect(
			done.rotation?.daily.contracts.find((entry) => entry.id === order.id)
		).toMatchObject({
			done: true,
			progress: order.goal,
		});
		expect(walletBars()).toBe(CONTRACT_ROTATION_DAILY_BARS);

		// More growth here and on a second server pays nothing more.
		const more = await accepted({ stats: { [order.statKey]: order.goal * 3 } });
		expect(more.contractXp).toEqual([]);
		await accepted({
			serverId: "expeditions-01",
			stats: { [order.statKey]: 0 },
		});
		const elsewhere = await accepted({
			serverId: "expeditions-01",
			stats: { [order.statKey]: order.goal * 2 },
		});
		expect(elsewhere.contractXp).toEqual([]);
		expect(
			payouts().filter((payout) => payout.contractId === order.id)
		).toHaveLength(1);
		expect(walletBars()).toBe(CONTRACT_ROTATION_DAILY_BARS);

		setSession({ user: merc });
		const board = await rotation();
		const shown = board.daily.contracts.find((entry) => entry.id === order.id);
		expect(shown?.progress).toBe(order.goal);
		expect(shown?.completedAt).toBe(new Date(clock).toISOString());
	});

	test("a resent or stale sync counts nothing", async () => {
		setClock(
			dayWhere((orders) => orders.some((order) => order.scope === "any"))
		);
		const order = boardOn("daily", clock).find(
			(entry) => entry.scope === "any"
		);
		if (!order || order.goal < 2) {
			// Every order for anywhere asks for more than one.
			expect(order?.goal).toBeGreaterThan(1);
			return;
		}
		await accepted({ stats: { [order.statKey]: 0 } });
		await accepted({ stats: { [order.statKey]: 1 } });
		const resent = await sync({ sequence: 2, stats: { [order.statKey]: 1 } });
		expect(resent.status).toBe(409);
		const stale = await sync({ sequence: 1, stats: { [order.statKey]: 1 } });
		expect(stale.status).toBe(409);
		setSession({ user: merc });
		expect(
			(await rotation()).daily.contracts.find((entry) => entry.id === order.id)
				?.progress
		).toBe(1);

		// Two copies of one sync racing past the route's check: only the one
		// that moves the mark counts.
		const db = database as unknown as Db;
		const report = {
			map: "mvm_decoy",
			missionId: null,
			sequence: 3,
			serverId: "teufort-01",
			stats: { [order.statKey]: 2 },
			steamId: merc.steamId,
		};
		await countRotationSync(db, report, null, 8, report, new Date(clock));
		await countRotationSync(db, report, null, 8, report, new Date(clock));
		expect(
			(await rotation()).daily.contracts.find((entry) => entry.id === order.id)
				?.progress
		).toBe(2);
	});

	test("an order for one map counts only on that map, and not when the map changed between syncs", async () => {
		setClock(
			dayWhere((orders) => orders.some((order) => order.scope === "map"))
		);
		const order = boardOn("daily", clock).find(
			(entry) => entry.scope === "map"
		);
		if (!order?.mapId) {
			throw new Error("No order for one map");
		}
		const elsewhere =
			["mvm_decoy", "mvm_coaltown"].find((map) => map !== order.mapId) ?? "";
		await accepted({ map: elsewhere, stats: { [order.statKey]: 0 } });
		// The map changed between the two syncs: where it was earned is unclear.
		await accepted({ map: order.mapId, stats: { [order.statKey]: 1 } });
		// On another map.
		await accepted({ map: elsewhere, stats: { [order.statKey]: 2 } });
		await accepted({ map: elsewhere, stats: { [order.statKey]: 3 } });
		setSession({ user: merc });
		const progress = async () =>
			(await rotation()).daily.contracts.find((entry) => entry.id === order.id)
				?.progress;
		expect(await progress()).toBe(0);
		await accepted({ map: order.mapId, stats: { [order.statKey]: 4 } });
		await accepted({ map: order.mapId, stats: { [order.statKey]: 5 } });
		expect(await progress()).toBe(1);
	});

	test("progress stays with its day: the new day starts at zero", async () => {
		setClock(
			dayWhere((orders) => orders.some((order) => order.scope === "any"))
		);
		const order = boardOn("daily", clock).find(
			(entry) => entry.scope === "any"
		);
		if (!order) {
			throw new Error("No order for anywhere");
		}
		await accepted({ stats: { [order.statKey]: 0 } });
		await accepted({ stats: { [order.statKey]: 1 } });
		setSession({ user: merc });
		setClock(clock + DAY);
		const next = await rotation();
		for (const contract of next.daily.contracts) {
			expect(
				contract.id.startsWith(`daily-${rotationPeriodKey("daily", clock)}-`)
			).toBe(true);
			expect(contract.progress).toBe(0);
		}
		expect(next.daily.freeReroll).toBe(true);
	});

	test("finishing every operation of the week earns the weekly star once", async () => {
		const { operations, quiet } = seedFinishedWeek();
		await accepted({ stats: { [quiet]: 0 } });
		const first = await accepted({ stats: { [quiet]: 1 } });
		const second = await accepted({ stats: { [quiet]: 2 } });
		const paid = [...first.contractXp, ...second.contractXp];
		expect(paid.filter((payout) => payout.kind === "star")).toEqual([
			{
				bars: CONTRACT_ROTATION_STAR_REWARD.bars,
				id: CONTRACT_ROTATION_STAR_ID,
				kind: "star",
				period: `week-${rotationPeriodKey("weekly", clock)}`,
				title: "Weekly star",
				xp: CONTRACT_ROTATION_STAR_REWARD.xp,
			},
		]);
		expect(paid.filter((payout) => payout.kind === "weekly")).toHaveLength(
			operations.length
		);
		expect(second.rotation?.weekly.star.done).toBe(true);
		const third = await accepted({ stats: { [quiet]: 3 } });
		expect(third.contractXp).toEqual([]);
		expect(
			payouts().filter(
				(payout) => payout.contractId === CONTRACT_ROTATION_STAR_ID
			)
		).toHaveLength(1);
		expect(walletBars()).toBe(
			operations.reduce((sum, operation) => sum + operation.reward.bars, 0) +
				CONTRACT_ROTATION_STAR_REWARD.bars
		);
		setSession({ user: merc });
		const board = await rotation();
		expect(board.weekly.bonus.completed).toBe(true);
		// Every paid contract counts once towards the plating; the star does not.
		expect(board.finished).toBe(payouts().length - 1);
		expect(board.finished).toBeGreaterThanOrEqual(operations.length);
		expect(
			board.weekly.contracts.every((contract) => contract.completedAt)
		).toBe(true);
	});
});

describe("Community goals", () => {
	test("each finished operation counts as a completed contract, the star does not", async () => {
		const { operations, quiet } = seedFinishedWeek();
		await accepted({ stats: { [quiet]: 0 } });
		await accepted({ stats: { [quiet]: 1 } });
		await accepted({ stats: { [quiet]: 2 } });
		expect(
			payouts().some(
				(payout) => payout.contractId === CONTRACT_ROTATION_STAR_ID
			)
		).toBe(true);
		const counted = database
			.documents("renown_community_tallies")
			.map(
				(row) =>
					(row.counts as Record<string, number>).contractsCompleted ?? 0
			)
			.reduce((sum, count) => sum + count, 0);
		expect(counted).toBe(operations.length);
	});
});

describe("A sync that crashes part-way", () => {
	const db = database as unknown as Db;
	const taker = { serverId: "teufort-01", steamId: merc.steamId };
	const count = (on: Db, sequence: number, stats: Record<string, number>) =>
		countRotationSync(
			on,
			{ ...taker, map: "mvm_decoy", missionId: null, sequence, stats },
			null,
			8,
			taker,
			new Date(clock)
		);

	// The board's writes: made, its counter, the progress, the finish time.
	for (const [name, nth] of [
		["renown_contract_rotation", 1],
		["renown_contract_rotation", 3],
		["renown_contract_rotation", 4],
		["renown_contract_payouts", 1],
		["renown_bar_ledger", 1],
		["renown_cosmetics", 1],
	] as const) {
		test(`before write ${nth} of ${name} is finished once by the next`, async () => {
			setClock(
				dayWhere((orders) => orders.some((order) => order.scope === "any"))
			);
			const order = boardOn("daily", clock).find(
				(entry) => entry.scope === "any"
			);
			if (!order) {
				throw new Error("No order for anywhere");
			}
			const stats = { [order.statKey]: order.goal };
			await count(db, 1, { [order.statKey]: 0 });
			await expect(
				count(interruptedDb(database, name, nth, crash), 2, stats)
			).rejects.toThrow("Example crash");

			// The next day, and two syncs at once: still that day's order, once.
			const finishedOn = clock;
			setClock(clock + DAY);
			const news = await Promise.all([
				count(db, 3, stats),
				count(db, 3, stats),
			]);
			expect(
				news
					.flatMap((entry) => entry.payouts)
					.filter((payout) => payout.id === order.id)
			).toHaveLength(1);
			expect(
				payouts().filter((payout) => payout.contractId === order.id)
			).toHaveLength(1);
			expect(walletBars()).toBe(CONTRACT_ROTATION_DAILY_BARS);
			const board = database
				.documents("renown_contract_rotation")
				.find((entry) => entry.kind === "daily");
			expect(board?.progress).toMatchObject({ [order.id]: order.goal });
			expect(board?.completedAt).toMatchObject({
				[order.id]: new Date(finishedOn),
			});
		});
	}

	test("before it pays the weekly star leaves the star to the next", async () => {
		const { operations, quiet } = seedFinishedWeek();
		await count(db, 1, { [quiet]: 0 });
		const stopped = interruptedDb(
			database,
			"renown_contract_payouts",
			operations.length + 1,
			crash
		);
		await expect(count(stopped, 2, { [quiet]: 1 })).rejects.toThrow();
		const { board } = await count(db, 3, { [quiet]: 1 });
		expect(board.weekly.star.done).toBe(true);
		expect(
			payouts().filter(
				(payout) => payout.contractId === CONTRACT_ROTATION_STAR_ID
			)
		).toHaveLength(1);
		expect(walletBars()).toBe(
			operations.reduce((sum, operation) => sum + operation.reward.bars, 0) +
				CONTRACT_ROTATION_STAR_REWARD.bars
		);
	});
});
