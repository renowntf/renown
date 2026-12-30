import { describe, expect, setSystemTime, test } from "bun:test";

import {
	type ContractRotation,
	parseRotation,
	parseRotationContract,
	rerolledTo,
	type RotationContract,
	withReroll,
} from "./contract-rotation";
import { askSiteTime } from "./site-clock";

// Example data only.
function contract(id: string): RotationContract {
	const parsed = parseRotationContract({ goal: 10, id, title: id });
	if (!parsed) {
		throw new Error("Not a contract");
	}
	return parsed;
}

const BOARD: ContractRotation = {
	daily: {
		contracts: [contract("daily-one"), contract("daily-two")],
		freeReroll: true,
		rerollItems: 2,
		rerollsLeft: 3,
		resetsAt: "2026-12-03T00:00:00.000Z",
	},
	finished: 4,
	weekly: {
		bonus: { completed: false, reward: { bars: 9, xp: 5000 } },
		contracts: [contract("weekly-one"), contract("weekly-two")],
		resetsAt: "2026-12-08T00:00:00.000Z",
	},
};

const ids = (list: readonly RotationContract[]) => list.map(({ id }) => id);

describe("what became of a reroll without an answer", () => {
	const after = withReroll(BOARD, "weekly-two", {
		contract: contract("weekly-new"),
		rerollsLeft: 2,
	});

	test("the new contract is the one in the old one's place", () => {
		expect(rerolledTo(BOARD, after, "weekly-two")?.id).toBe("weekly-new");
		expect(rerolledTo(BOARD, BOARD, "weekly-two")).toBeNull();
		expect(rerolledTo(BOARD, after, "daily-one")).toBeNull();
	});

	test("a new week is not a reroll", () => {
		const resetsAt = "2026-12-15T00:00:00.000Z";
		const nextWeek = { ...after, weekly: { ...after.weekly, resetsAt } };
		expect(rerolledTo(BOARD, nextWeek, "weekly-two")).toBeNull();
	});
});

describe("the boards after a reroll", () => {
	test("a weekly operation takes an item and leaves the free reroll", () => {
		const next = withReroll(BOARD, "weekly-two", {
			contract: contract("weekly-new"),
			rerollsLeft: 2,
		});
		expect(ids(next.weekly.contracts)).toEqual(["weekly-one", "weekly-new"]);
		expect(next.weekly.bonus).toEqual(BOARD.weekly.bonus);
		expect(ids(next.daily.contracts)).toEqual(["daily-one", "daily-two"]);
		expect(next.daily.freeReroll).toBe(true);
		expect(next.daily.rerollItems).toBe(1);
		expect(next.daily.rerollsLeft).toBe(2);
	});

	test("a daily order takes the free reroll first, then an item", () => {
		const first = withReroll(BOARD, "daily-one", {
			contract: contract("daily-new"),
			rerollsLeft: null,
		});
		expect(ids(first.daily.contracts)).toEqual(["daily-new", "daily-two"]);
		expect(ids(first.weekly.contracts)).toEqual(["weekly-one", "weekly-two"]);
		expect(first.daily.freeReroll).toBe(false);
		expect(first.daily.rerollItems).toBe(2);
		expect(first.daily.rerollsLeft).toBe(2);
		const second = withReroll(first, "daily-two", {
			contract: contract("daily-newer"),
			rerollsLeft: null,
		});
		expect(second.daily.rerollItems).toBe(1);
		expect(second.daily.rerollsLeft).toBe(1);
	});
});

describe("the reset times", () => {
	test("a device clock ahead of the API does not skip a reset", () => {
		// Ten to midnight for the API, ten past on the device.
		setSystemTime(new Date("2026-12-03T00:10:00.000Z"));
		try {
			askSiteTime()("2026-12-02T23:50:00.000Z");
			const board = parseRotation(BOARD);
			expect(board?.daily.resetsAt).toBe("2026-12-03T00:00:00.000Z");
			expect(board?.weekly.resetsAt).toBe("2026-12-08T00:00:00.000Z");
		} finally {
			askSiteTime()(new Date().toISOString());
			setSystemTime();
		}
	});
});
