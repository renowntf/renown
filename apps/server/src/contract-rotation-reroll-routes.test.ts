import { describe, expect, test } from "bun:test";
import { dailyOrderIds, weeklyOperationIds } from "@renown/game-data";
import type { Db } from "mongodb";

import {
	boardOn,
	dayWhere,
	expectSiteShape,
	payouts,
	rerollsHeld,
	seedRerolls,
} from "./contract-rotation-fixtures";
import {
	accepted,
	clock,
	database,
	EMAIL_ONLY,
	merc,
	reroll,
	rotation,
	setClock,
	setSession,
	TUESDAY_START,
	useContractRotationRoutes,
} from "./contract-rotation-routes-harness";
import { crash, interruptedDb } from "./test-helpers/interrupted-db";

// Contract rotation through the API: rerolling a daily order.

useContractRotationRoutes();

// After the harness, which mocks the env this loads.
const { rerollRotationContract } = await import("./contract-rotation-reroll");
const { punchDailyDuty } = await import("./daily-duty-punch");

describe("Rerolls", () => {
	test("guests, accounts without Steam, other sites and bad requests are refused", async () => {
		const id = dailyOrderIds("2026-11-30")[0];
		expect((await reroll(id)).status).toBe(401);
		setSession({ user: EMAIL_ONLY });
		expect((await reroll(id)).status).toBe(409);
		setSession({ user: merc });
		expect((await reroll(id, "https://example.invalid")).status).toBe(403);
		expect((await reroll("")).status).toBe(400);
		expect((await reroll(42)).status).toBe(400);
		expect((await reroll("daily-2026-11-30-nothing")).status).toBe(404);
		expect((await reroll(dailyOrderIds("2026-11-29")[0])).status).toBe(409);
	});

	test("the free reroll goes first, then Contract Rerolls, then none", async () => {
		setSession({ user: merc });
		seedRerolls(1);
		const [first, second, third] = dailyOrderIds("2026-11-30");
		const free = await reroll(first);
		expect(free.status).toBe(200);
		expect(free.body.rerollsLeft).toBe(1);
		expect(free.body.contract.id).toMatch(/^daily-2026-11-30-r1-[a-z]+$/);
		expect(free.body.contract.progress).toBe(0);
		expect(rerollsHeld()).toBe(1);

		const item = await reroll(second);
		expect(item.status).toBe(200);
		expect(item.body.rerollsLeft).toBe(0);
		expect(item.body.contract.id).toMatch(/^daily-2026-11-30-r2-[a-z]+$/);
		expect(rerollsHeld()).toBe(0);

		const none = await reroll(third);
		expect(none.status).toBe(409);
		expect(none.body.error).toContain("No rerolls left");

		const board = await rotation();
		expect(board.daily.contracts.map((contract) => contract.id)).toEqual([
			free.body.contract.id,
			item.body.contract.id,
			third ?? "",
		]);
		expect(
			new Set(
				board.daily.contracts.map((contract) => contract.id.split("-").at(-1))
			).size
		).toBe(3);
		expect(board.daily).toMatchObject({
			freeReroll: false,
			rerollItems: 0,
			rerollsLeft: 0,
		});
		expectSiteShape(board, clock);
	});

	test("a reroll sent twice swaps once and spends once", async () => {
		setSession({ user: merc });
		seedRerolls(2);
		const [first] = dailyOrderIds("2026-11-30");
		const once = await reroll(first);
		const twice = await reroll(first);
		expect(once.status).toBe(200);
		expect(twice.status).toBe(200);
		expect(twice.body).toEqual(once.body);
		expect(rerollsHeld()).toBe(2);
		expect((await rotation()).daily.rerollsLeft).toBe(2);
	});

	test("each slot can be rerolled once a period", async () => {
		setSession({ user: merc });
		seedRerolls(3);
		const [first] = dailyOrderIds("2026-11-30");
		const swapped = await reroll(first);
		expect(swapped.status).toBe(200);
		const again = await reroll(swapped.body.contract.id);
		expect(again.status).toBe(409);
		expect(again.body.error).toContain("rerolled already");
		expect(rerollsHeld()).toBe(3);

		// A new day, a new board and a new free reroll.
		setClock(TUESDAY_START + 3_600_000);
		const [tuesday] = dailyOrderIds("2026-12-01");
		expect((await reroll(tuesday)).status).toBe(200);
		expect(rerollsHeld()).toBe(3);
	});

	test("a finished order cannot be rerolled", async () => {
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
		await accepted({ stats: { [order.statKey]: order.goal } });
		setSession({ user: merc });
		const refused = await reroll(order.id);
		expect(refused.status).toBe(409);
		expect(refused.body.error).toContain("already complete");
		expect((await rotation()).daily.freeReroll).toBe(true);
	});

	test("an order that a sync finishes right before the swap stays, paid, and costs no reroll", async () => {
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
		// The board's writes: the board itself, then the swap.
		const overtaken = interruptedDb(
			database,
			"renown_contract_rotation",
			2,
			() => accepted({ stats: { [order.statKey]: order.goal } })
		);
		const refused = await rerollRotationContract(
			overtaken,
			merc.steamId,
			order.id,
			new Date(clock)
		);
		expect(refused).toMatchObject({ status: 409 });
		setSession({ user: merc });
		const { daily } = await rotation();
		expect(daily.freeReroll).toBe(true);
		expect(
			daily.contracts.find((entry) => entry.id === order.id)?.completedAt
		).toBeDefined();
		expect(
			payouts().filter((payout) => payout.contractId === order.id)
		).toHaveLength(1);
	});

	test("a weekly operation takes a Contract Reroll, never the free one", async () => {
		setSession({ user: merc });
		const [operation] = weeklyOperationIds("2026-11-24");
		const refused = await reroll(operation);
		expect(refused.status).toBe(409);
		expect(refused.body.error).toContain("Contract Reroll");
		seedRerolls(1);
		const swapped = await reroll(operation);
		expect(swapped.status).toBe(200);
		expect(swapped.body.contract.id).toMatch(/^weekly-2026-11-24-r1-[a-z]+$/);
		expect(swapped.body.rerollsLeft).toBe(1);
		expect(rerollsHeld()).toBe(0);
		const board = await rotation();
		expect(board.daily.freeReroll).toBe(true);
		expect(board.weekly.contracts[0]?.id).toBe(swapped.body.contract.id);
	});

	test("progress made on a swapped order is not carried over, and the new one counts from the next sync", async () => {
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
		const swapped = await reroll(order.id);
		expect(swapped.status).toBe(200);
		expect(swapped.body.contract.progress).toBe(0);
		const after = await accepted({ stats: { [order.statKey]: 2 } });
		expect(
			after.rotation?.daily.contracts.some((entry) => entry.id === order.id)
		).toBe(false);
	});
});

describe("A Contract Reroll is spent once", () => {
	const WEEK = "2026-11-24";
	const [operation = "", second = ""] = weeklyOperationIds(WEEK);
	const send = (contractId: string, on = database as unknown as Db) =>
		rerollRotationContract(on, merc.steamId, contractId, new Date(clock));
	/** The board's swaps this week, and the holds still open. */
	const swaps = () =>
		(database
			.documents("renown_contract_rotation")
			.find((board) => board._id === `${merc.steamId}:weekly:${WEEK}`)?.swaps ??
			[]) as { from: string; to: string }[];
	const holds = () =>
		(database.documents("renown_daily_duty")[0]?.rerollHolds ?? []) as string[];

	test("the same reroll twice at once swaps once and gives the other back", async () => {
		setSession({ user: merc });
		seedRerolls(2);
		const [one, two] = await Promise.all([
			reroll(operation),
			reroll(operation),
		]);
		expect([one.status, two.status]).toEqual([200, 200]);
		expect(two.body.contract.id).toBe(one.body.contract.id);
		expect((await reroll(operation)).body.rerollsLeft).toBe(2);
		expect(swaps()).toHaveLength(1);
		expect(rerollsHeld()).toBe(1);
		expect(holds()).toEqual([]);
	});

	test("a crash before the swap keeps the reroll, and retries spend it once", async () => {
		setSession({ user: merc });
		seedRerolls(1);
		// The board's writes: the board itself, the swap, the end of the hold.
		const crashed = interruptedDb(
			database,
			"renown_contract_rotation",
			2,
			crash
		);
		await expect(send(operation, crashed)).rejects.toThrow("Example crash");
		expect(swaps()).toHaveLength(0);
		expect(rerollsHeld()).toBe(0);
		expect((await rotation()).daily.rerollItems).toBe(1);

		const retries = await Promise.all([reroll(operation), reroll(operation)]);
		expect(retries.some((retry) => retry.status === 200)).toBe(true);
		expect((await reroll(operation)).status).toBe(200);
		expect(swaps()).toHaveLength(1);
		expect(rerollsHeld()).toBe(0);
		expect(holds()).toEqual([]);
	});

	test("a crash after the swap gives nothing back", async () => {
		setSession({ user: merc });
		for (const [index, [name, nth]] of (
			[
				["renown_contract_rotation", 3],
				["renown_daily_duty", 2],
			] as const
		).entries()) {
			seedRerolls(1);
			const contractId = [operation, second][index] ?? "";
			const crashed = interruptedDb(database, name, nth, crash);
			await expect(send(contractId, crashed)).rejects.toThrow("Example crash");
			expect(swaps()).toHaveLength(index + 1);
			const again = await Promise.all([reroll(contractId), reroll(contractId)]);
			expect(again.map((answer) => answer.status)).toEqual([200, 200]);
			expect(swaps()).toHaveLength(index + 1);
			expect(rerollsHeld()).toBe(0);
			expect(holds()).toEqual([]);
		}
	});

	test("a reroll given back by a later attempt pays no swap", async () => {
		seedRerolls(1);
		// Right before its swap, the same reroll is sent again and goes first:
		// it gives the one Contract Reroll back and spends it itself.
		const overtaken = interruptedDb(
			database,
			"renown_contract_rotation",
			2,
			() => send(operation)
		);
		expect(await send(operation, overtaken)).toMatchObject({
			contract: { id: swaps()[0]?.to },
		});
		expect(swaps()).toHaveLength(1);
		expect(rerollsHeld()).toBe(0);
		expect(holds()).toEqual([]);

		// Another operation goes first, and there is none left for this one.
		seedRerolls(1);
		const [, , third = "", fourth = ""] = weeklyOperationIds(WEEK);
		const beaten = interruptedDb(database, "renown_contract_rotation", 2, () =>
			send(third)
		);
		expect(await send(fourth, beaten)).toMatchObject({ status: 409 });
		expect(swaps().map((swap) => swap.from)).toEqual([operation, third]);
		expect(rerollsHeld()).toBe(0);
		expect(holds()).toEqual([]);
	});

	test("a daily punch at the same moment does not bring a spent reroll back", async () => {
		seedRerolls(1);
		// Right before the punch is written, a swap spends the Contract Reroll.
		const overtaken = interruptedDb(database, "renown_daily_duty", 1, () =>
			send(operation)
		);
		const punched = await punchDailyDuty(
			overtaken,
			merc.steamId,
			"site",
			new Date(clock)
		);
		expect(punched?.day).toBe(1);
		expect(swaps()).toHaveLength(1);
		expect(rerollsHeld()).toBe(0);
		expect(holds()).toEqual([]);
	});
});
