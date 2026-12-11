import { describe, expect, test } from "bun:test";
import { existsSync } from "node:fs";
import {
	CONTRACT_ROTATION_DAILY_COUNT,
	CONTRACT_ROTATION_STAR_ID,
	CONTRACT_ROTATION_STAR_REWARD,
	dailyOrderIds,
	weeklyOperationIds,
} from "@renown/game-data";

import {
	expectSiteShape,
	seedRerolls,
	SITE_PARSER,
} from "./contract-rotation-fixtures";
import {
	clock,
	DAY,
	database,
	merc,
	MONDAY_LATE,
	reroll,
	rotation,
	setClock,
	setSession,
	TUESDAY_START,
	useContractRotationRoutes,
} from "./contract-rotation-routes-harness";

// Contract rotation through the API: the board of daily orders and weekly operations.

useContractRotationRoutes();

describe("The board", () => {
	test("picks by date: the same all day, new orders at 00:00 UTC, new operations on Tuesday", async () => {
		const monday = await rotation();
		expect(monday.daily.contracts.map((contract) => contract.id)).toEqual(
			dailyOrderIds("2026-11-30")
		);
		expect(monday.daily.contracts).toHaveLength(CONTRACT_ROTATION_DAILY_COUNT);
		expect(monday.weekly.contracts.map((contract) => contract.id)).toEqual(
			weeklyOperationIds("2026-11-24")
		);
		expect(monday.daily.resetsAt).toBe("2026-12-01T00:00:00.000Z");
		expect(monday.weekly.resetsAt).toBe("2026-12-01T00:00:00.000Z");

		setClock(MONDAY_LATE);
		expect(await rotation()).toEqual(monday);

		setClock(TUESDAY_START);
		const tuesday = await rotation();
		expect(tuesday.daily.contracts.map((contract) => contract.id)).toEqual(
			dailyOrderIds("2026-12-01")
		);
		expect(tuesday.weekly.contracts.map((contract) => contract.id)).toEqual(
			weeklyOperationIds("2026-12-01")
		);
		expect(tuesday.daily.resetsAt).toBe("2026-12-02T00:00:00.000Z");
		expect(tuesday.weekly.resetsAt).toBe("2026-12-08T00:00:00.000Z");

		setClock(TUESDAY_START + DAY + 3_600_000);
		const wednesday = await rotation();
		expect(wednesday.daily.contracts.map((contract) => contract.id)).toEqual(
			dailyOrderIds("2026-12-02")
		);
		expect(wednesday.weekly).toEqual({
			...tuesday.weekly,
			resetsAt: "2026-12-08T00:00:00.000Z",
		});
	});

	test("a guest reads the board with no progress and no rerolls", async () => {
		const answer = await rotation();
		expect(answer.daily.rerollsLeft).toBe(0);
		expect(answer.daily.freeReroll).toBeUndefined();
		expect(answer.daily.rerollItems).toBeUndefined();
		expect(answer.finished).toBeUndefined();
		expect(answer.weekly.bonus).toEqual({
			completed: false,
			reward: CONTRACT_ROTATION_STAR_REWARD,
		});
		for (const contract of [
			...answer.daily.contracts,
			...answer.weekly.contracts,
		]) {
			expect(contract.progress).toBe(0);
			expect(contract.completedAt).toBeUndefined();
		}
		expectSiteShape(answer, clock);
	});

	test("a merc signed in with Steam sees the free reroll and Contract Rerolls held", async () => {
		setSession({ user: merc });
		seedRerolls(2);
		const answer = await rotation();
		expect(answer.daily.freeReroll).toBe(true);
		expect(answer.daily.rerollItems).toBe(2);
		expect(answer.daily.rerollsLeft).toBe(3);
		expect(answer.finished).toBe(0);
		expectSiteShape(answer, clock);
	});

	test("finished counts every contract paid to the merc, all time, not the weekly star", async () => {
		setSession({ user: merc });
		const paid = (
			contractId: string,
			paidPeriod: string,
			steamId = merc.steamId
		) => ({
			_id: `${steamId}:${contractId}:${paidPeriod}`,
			announcedAt: null,
			announcedBy: null,
			contractId,
			paidPeriod,
			steamId,
			struckAt: new Date(clock),
			xp: 100,
		});
		database.seed("renown_contract_payouts", [
			paid("season-robots-1", "season-0"),
			paid("daily-2026-11-29-healing", "2026-11-29"),
			paid("daily-2026-11-30-healing", "2026-11-30"),
			paid("weekly-2026-11-24-tanks", "2026-11-24"),
			paid(CONTRACT_ROTATION_STAR_ID, "2026-11-24"),
			paid("daily-2026-11-30-healing", "2026-11-30", "76561190000000001"),
		]);
		expect((await rotation()).finished).toBe(4);
	});

	test.skipIf(!existsSync(SITE_PARSER))(
		"the site's parser reads every answer whole",
		async () => {
			const site = (await import(SITE_PARSER)) as {
				parseRerollAnswer: (value: unknown) => unknown;
				parseRotation: (value: unknown, now?: number) => unknown;
			};
			setSession({ user: merc });
			seedRerolls(1);
			const answer = await rotation();
			const parsed = site.parseRotation(answer, clock) as {
				daily: {
					contracts: { id: string }[];
					freeReroll: boolean;
					rerollItems: number;
					rerollsLeft: number;
					resetsAt: string;
				};
				weekly: { contracts: { id: string }[]; resetsAt: string };
			};
			expect(parsed.daily.contracts.map((contract) => contract.id)).toEqual(
				answer.daily.contracts.map((contract) => contract.id)
			);
			expect(parsed.weekly.contracts.map((contract) => contract.id)).toEqual(
				answer.weekly.contracts.map((contract) => contract.id)
			);
			expect(parsed.daily.resetsAt).toBe(answer.daily.resetsAt);
			expect(parsed.weekly.resetsAt).toBe(answer.weekly.resetsAt);
			expect(parsed.daily.freeReroll).toBe(true);
			expect(parsed.daily.rerollItems).toBe(1);
			expect(parsed.daily.rerollsLeft).toBe(2);
			const first = answer.daily.contracts[0]?.id ?? "";
			const swapped = await reroll(first);
			expect(swapped.status).toBe(200);
			const read = site.parseRerollAnswer(swapped.body) as {
				contract: { id: string };
				rerollsLeft: number;
			};
			expect(read.contract.id).toBe(swapped.body.contract.id);
			expect(read.rerollsLeft).toBe(1);
		}
	);
});
