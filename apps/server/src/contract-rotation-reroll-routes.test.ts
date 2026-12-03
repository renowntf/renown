import { describe, expect, test } from "bun:test";
import { dailyOrderIds, weeklyOperationIds } from "@renown/game-data";

import {
	boardOn,
	dayWhere,
	expectSiteShape,
	rerollsHeld,
	seedRerolls,
} from "./contract-rotation-fixtures";
import {
	accepted,
	clock,
	EMAIL_ONLY,
	merc,
	reroll,
	rotation,
	setClock,
	setSession,
	TUESDAY_START,
	useContractRotationRoutes,
} from "./contract-rotation-routes-harness";

// Contract rotation through the API: rerolling a daily order.

useContractRotationRoutes();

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
