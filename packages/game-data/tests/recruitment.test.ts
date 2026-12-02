import { describe, expect, test } from "bun:test";

import {
	callUpPath,
	EARLY_REWARDS,
	earlyRewardEarned,
	nextReferral,
	nextStreak,
	type RecruitDrive,
	recruitXp,
} from "../src/index";

const empty: RecruitDrive = {
	checkIns: { best: 0, streak: 0, today: false, total: 0 },
	done: [],
	referrals: { code: "R0001", enlisted: 0, steam: 0 },
};

describe("recruitment drive", () => {
	test("XP adds orders, check-ins, streaks and friends", () => {
		expect(recruitXp(empty)).toBe(0);
		expect(recruitXp({ ...empty, done: ["enlist", "steam"] })).toBe(500);
		const drive: RecruitDrive = {
			checkIns: { best: 7, streak: 2, today: true, total: 10 },
			done: ["enlist"],
			referrals: { code: "R0001", enlisted: 2, steam: 1 },
		};
		// 250 + 10 x 50 + (100 + 300) + 2 x 500 + 250
		expect(recruitXp(drive)).toBe(2400);
	});

	test("streak rewards stay paid after a broken streak", () => {
		const kept = recruitXp({
			...empty,
			checkIns: { best: 7, streak: 0, today: false, total: 7 },
		});
		expect(kept).toBe(7 * 50 + 100 + 300);
	});

	test("next rewards and the call-up link", () => {
		expect(nextStreak(0)?.days).toBe(3);
		expect(nextStreak(30)).toBeNull();
		expect(nextReferral(1)?.friends).toBe(3);
		expect(callUpPath("R0042")).toBe("/enlist?by=R0042");
	});
	test("early rewards follow the drive", () => {
		const has = (id: string, drive: RecruitDrive, steam: boolean) => {
			const reward = EARLY_REWARDS.find((entry) => entry.id === id);
			if (!reward) throw new Error(id);
			return earlyRewardEarned(reward, drive, { steam });
		};
		expect(has("founding-merc", empty, false)).toBeTrue();
		expect(has("day-one-ready", empty, false)).toBeFalse();
		expect(has("day-one-ready", empty, true)).toBeTrue();
		const busy: RecruitDrive = {
			...empty,
			checkIns: { best: 7, streak: 1, today: true, total: 8 },
			referrals: { code: "R0001", enlisted: 3, steam: 0 },
		};
		expect(has("early-bird", busy, false)).toBeTrue();
		expect(has("title-day-one", busy, false)).toBeFalse();
		expect(has("title-squad-leader", busy, false)).toBeTrue();
		expect(has("poster-banner", busy, false)).toBeFalse();
	});
});
