import { describe, expect, test } from "bun:test";
import {
	CONTRACT_TRACK_MAX,
	dailyOrderIds,
	weeklyOperationIds,
} from "@renown/game-data";

import { boardOn, dayWhere, expectSiteShape } from "./contract-rotation-fixtures";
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
	track,
	TUESDAY_START,
	useContractRotationRoutes,
} from "./contract-rotation-routes-harness";

// Contract rotation through the API: the contracts a merc tracks in game.

useContractRotationRoutes();

const [firstOrder = "", secondOrder = "", thirdOrder = ""] =
	dailyOrderIds("2026-11-30");
const [operation = ""] = weeklyOperationIds("2026-11-24");

/** Ids the board shows as tracked, daily orders first. */
async function shownTracked(): Promise<string[]> {
	const { daily, weekly } = await rotation();
	return [...daily.contracts, ...weekly.contracts]
		.filter((contract) => contract.tracked)
		.map((contract) => contract.id);
}

describe("Tracked contracts", () => {
	test("guests, accounts without Steam, other sites and bad requests are refused", async () => {
		expect((await track(firstOrder)).status).toBe(401);
		setSession({ user: EMAIL_ONLY });
		expect((await track(firstOrder)).status).toBe(409);
		setSession({ user: merc });
		expect(
			(await track(firstOrder, true, "https://example.invalid")).status
		).toBe(403);
		expect((await track("")).status).toBe(400);
		expect((await track(42)).status).toBe(400);
		expect((await track(firstOrder, "yes")).status).toBe(400);
		expect((await track("daily-2026-11-30-nothing")).status).toBe(404);
		expect((await track(dailyOrderIds("2026-11-29")[0])).status).toBe(404);
		expect(await shownTracked()).toEqual([]);
	});

	test("an order and an operation are tracked, and one is let go", async () => {
		setSession({ user: merc });
		expect((await track(operation)).body.tracked).toEqual([operation]);
		expect((await track(firstOrder)).body.tracked).toEqual([
			operation,
			firstOrder,
		]);
		expect(await shownTracked()).toEqual([firstOrder, operation]);
		expectSiteShape(await rotation(), clock);

		expect((await track(operation, false)).body.tracked).toEqual([firstOrder]);
		expect(await shownTracked()).toEqual([firstOrder]);

		setSession(null);
		expect(await shownTracked()).toEqual([]);
	});

	test("the same request twice changes nothing, and letting go of an unknown one is fine", async () => {
		setSession({ user: merc });
		expect((await track(secondOrder, false)).body.tracked).toEqual([]);
		await track(firstOrder);
		expect((await track(firstOrder)).body.tracked).toEqual([firstOrder]);
		expect((await track("season-kill-feed", false)).body.tracked).toEqual([
			firstOrder,
		]);
	});

	test("one more than the most is refused until one is let go", async () => {
		setSession({ user: merc });
		for (const id of [firstOrder, secondOrder, thirdOrder]) {
			expect((await track(id)).status).toBe(200);
		}
		const refused = await track(operation);
		expect(refused.status).toBe(409);
		expect(refused.body.error).toContain(`${CONTRACT_TRACK_MAX} contracts`);
		await track(secondOrder, false);
		expect((await track(operation)).body.tracked).toEqual([
			firstOrder,
			thirdOrder,
			operation,
		]);
	});

	test("many at once never track more than the most", async () => {
		setSession({ user: merc });
		const answers = await Promise.all(
			[firstOrder, secondOrder, thirdOrder, operation].map((id) => track(id))
		);
		const tracked = await shownTracked();
		expect(tracked.length).toBeLessThanOrEqual(CONTRACT_TRACK_MAX);
		expect(tracked).toHaveLength(
			answers.filter((answer) => answer.status === 200).length
		);
	});

	test("an order rerolled away gives its place back", async () => {
		setSession({ user: merc });
		await track(firstOrder);
		await track(secondOrder);
		const swapped = await reroll(firstOrder);
		expect(swapped.status).toBe(200);
		expect(await shownTracked()).toEqual([secondOrder]);
		expect((await track(swapped.body.contract.id)).body.tracked).toEqual([
			secondOrder,
			swapped.body.contract.id,
		]);
	});

	test("yesterday's orders hold no place today", async () => {
		setSession({ user: merc });
		for (const id of [firstOrder, secondOrder, thirdOrder]) {
			await track(id);
		}
		setClock(TUESDAY_START);
		expect(await shownTracked()).toEqual([]);
		const [today = ""] = dailyOrderIds("2026-12-01");
		expect((await track(today)).body.tracked).toEqual([today]);
		expect(database.documents("renown_tracked_contracts")).toMatchObject([
			{ _id: merc.steamId, ids: [today] },
		]);
	});

	test("the sync answer marks them, and a finished one is let go", async () => {
		setClock(
			dayWhere((orders) => orders.some((order) => order.scope === "any"))
		);
		const order = boardOn("daily", clock).find(
			(entry) => entry.scope === "any"
		);
		if (!order) {
			throw new Error("No order for anywhere");
		}
		setSession({ user: merc });
		await track(order.id);
		const before = await accepted({ stats: { [order.statKey]: 0 } });
		expect(
			before.rotation?.daily.contracts
				.filter((entry) => entry.tracked)
				.map((entry) => entry.id)
		).toEqual([order.id]);
		expect(
			before.rotation?.weekly.contracts.some((entry) => entry.tracked)
		).toBe(false);

		const done = await accepted({ stats: { [order.statKey]: order.goal } });
		expect(
			done.rotation?.daily.contracts.find((entry) => entry.id === order.id)
		).toMatchObject({ done: true, tracked: false });
		expect(await shownTracked()).toEqual([]);
		const refused = await track(order.id);
		expect(refused.status).toBe(409);
		expect(refused.body.error).toContain("already complete");
	});
});
