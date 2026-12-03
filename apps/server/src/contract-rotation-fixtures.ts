import { expect } from "bun:test";
import { fileURLToPath } from "node:url";
import {
	CONTRACT_ROTATION_STAT_KEYS,
	type ContractRotationAnswer,
	type ContractRotationEntry,
	type ContractRotationKind,
	rotationBoard,
	rotationContract,
	rotationPeriodKey,
} from "@renown/game-data";

import {
	clock,
	DAY,
	database,
	MONDAY_NOON,
	merc,
} from "./contract-rotation-routes-harness";

// The boards, wallets and answer checks of the contract rotation route tests.

export function boardOn(
	kind: ContractRotationKind,
	at: number
): ContractRotationEntry[] {
	return rotationBoard(kind, rotationPeriodKey(kind, at)).map(
		(id) => rotationContract(id) as ContractRotationEntry
	);
}

/** Noon of the first day from Monday on whose orders pass `check`. */
export function dayWhere(
	check: (orders: ContractRotationEntry[]) => boolean
): number {
	for (let day = 0; day < 120; day++) {
		const at = MONDAY_NOON + day * DAY;
		if (check(boardOn("daily", at))) {
			return at;
		}
	}
	throw new Error("No day in four months has such orders");
}

export function payouts() {
	return database
		.documents("renown_contract_payouts")
		.filter((payout) => payout.steamId === merc.steamId);
}

export function walletScrap(): number {
	const wallet = database
		.documents("renown_cosmetics")
		.find((entry) => entry._id === merc.steamId);
	return typeof wallet?.metalScrap === "number" ? wallet.metalScrap : 0;
}

export function seedRerolls(count: number) {
	database.seed("renown_daily_duty", [
		{
			_id: merc.steamId,
			banners: 0,
			best: 0,
			boostUntil: null,
			lastBy: "site",
			lastDay: -1,
			pendingBoostHours: 0,
			rerolls: count,
			slips: 0,
			streak: 0,
			total: 0,
			updatedAt: new Date(clock),
		},
	]);
}

export function rerollsHeld(): number {
	const duty = database
		.documents("renown_daily_duty")
		.find((entry) => entry._id === merc.steamId);
	return typeof duty?.rerolls === "number" ? duty.rerolls : 0;
}

const CONTRACT_KEYS = new Set([
	"completedAt",
	"description",
	"goal",
	"id",
	"mapId",
	"missionId",
	"progress",
	"reward",
	"statKey",
	"title",
]);

/** Checks an answer field by field the way the site's parser
 *  (apps/web/src/components/contract-rotation.ts) reads it. */
export function expectSiteShape(answer: ContractRotationAnswer, now: number) {
	for (const contract of [
		...answer.daily.contracts,
		...answer.weekly.contracts,
	]) {
		for (const key of Object.keys(contract)) {
			expect(CONTRACT_KEYS.has(key)).toBe(true);
		}
		expect(contract.id).toMatch(/^(daily|weekly)-\d{4}-\d{2}-\d{2}-/);
		expect(contract.title.trim().length).toBeGreaterThan(0);
		expect(contract.description.trim().length).toBeGreaterThan(0);
		expect(Number.isInteger(contract.goal) && contract.goal > 0).toBe(true);
		expect(Number.isInteger(contract.progress)).toBe(true);
		expect(contract.progress).toBeGreaterThanOrEqual(0);
		expect(contract.progress).toBeLessThanOrEqual(contract.goal);
		expect(CONTRACT_ROTATION_STAT_KEYS).toContain(
			contract.statKey as (typeof CONTRACT_ROTATION_STAT_KEYS)[number]
		);
		expect(Object.keys(contract.reward).sort()).toEqual(["metalScrap", "xp"]);
		if (contract.completedAt !== undefined) {
			expect(Number.isNaN(Date.parse(contract.completedAt))).toBe(false);
		}
	}
	expect(answer.daily.contracts.length).toBeLessThanOrEqual(5);
	expect(answer.weekly.contracts.length).toBeLessThanOrEqual(10);
	expect(Date.parse(answer.daily.resetsAt)).toBeGreaterThan(now);
	expect(Date.parse(answer.weekly.resetsAt)).toBeGreaterThan(now);
	expect(Number.isInteger(answer.daily.rerollsLeft)).toBe(true);
	expect(typeof answer.weekly.bonus.completed).toBe("boolean");
	expect(Object.keys(answer.weekly.bonus.reward).sort()).toEqual([
		"metalScrap",
		"xp",
	]);
}

// The site's own parser, when the site's worktree sits next to this one.
export const SITE_PARSER = fileURLToPath(
	new URL(
		"../../../../renown-redesign/apps/web/src/components/contract-rotation.ts",
		import.meta.url
	)
);
