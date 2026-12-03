import { describe, expect, test } from "bun:test";

import {
	activeSurge,
	extraSurgeId,
	findSurge,
	isSurgeQuietHour,
	nextSurges,
	parseSurgesAnswer,
	SURGE_ID_PATTERN,
	surgeClashProblem,
	surgesAnswer,
	surgesForDay,
	surgeTimeline,
} from "../src/surge-plan";
import {
	DEFAULT_SURGE_CONFIG,
	normalizeSurgeConfig,
	type Surge,
	SURGE_GAP_MINUTES,
	surgeConfigProblem,
} from "../src/surges";

const MINUTE = 60_000;
const DAY = 86_400_000;
const FIRST = Date.UTC(2026, 0, 1);

function days(count: number): Date[] {
	return Array.from(
		{ length: count },
		(_, index) => new Date(FIRST + index * DAY)
	);
}

function gapsHold(list: readonly Surge[]): boolean {
	const sorted = [...list].sort(
		(a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt)
	);
	return sorted.every(
		(surge, index) =>
			index === 0 ||
			Date.parse(surge.startsAt) - Date.parse(sorted[index - 1]!.endsAt) >=
				SURGE_GAP_MINUTES * MINUTE
	);
}

describe("surge plan", () => {
	test("the same day always plans the same events", () => {
		expect(surgesForDay("2026-11-30T17:00:00Z")).toEqual(
			surgesForDay(new Date("2026-11-30T00:00:00Z"))
		);
		expect(surgesForDay("2026-11-30")).not.toEqual(surgesForDay("2026-12-01"));
	});

	test("8 Rushes of 5 minutes and 4 Storms of 15 minutes a day, ids by kind", () => {
		for (const day of days(120)) {
			const plan = surgesForDay(day);
			const rushes = plan.filter((surge) => surge.kind === "double_xp");
			const storms = plan.filter((surge) => surge.kind === "overcharge");
			expect(rushes).toHaveLength(8);
			expect(storms).toHaveLength(4);
			for (const surge of rushes) {
				expect(Date.parse(surge.endsAt) - Date.parse(surge.startsAt)).toBe(
					5 * MINUTE
				);
			}
			for (const surge of storms) {
				expect(Date.parse(surge.endsAt) - Date.parse(surge.startsAt)).toBe(
					15 * MINUTE
				);
			}
			expect(
				plan.every((surge) => SURGE_ID_PATTERN.test(surge.id) && !surge.flash)
			).toBe(true);
			expect(new Set(plan.map((surge) => surge.id)).size).toBe(12);
		}
	});

	test("at least 5 of 8 Rushes and 3 of 4 Storms start in quiet hours", () => {
		for (const day of days(366)) {
			const plan = surgesForDay(day);
			const quiet = (kind: string) =>
				plan.filter(
					(surge) =>
						surge.kind === kind && isSurgeQuietHour(new Date(surge.startsAt))
				).length;
			expect(quiet("double_xp")).toBeGreaterThanOrEqual(5);
			expect(quiet("overcharge")).toBeGreaterThanOrEqual(3);
		}
	});

	test("quiet hours: 06 to 14 UTC every day, 15 to 21 UTC on weekdays only", () => {
		expect(isSurgeQuietHour(new Date("2026-12-01T06:00:00Z"))).toBe(true);
		expect(isSurgeQuietHour(new Date("2026-12-01T13:59:00Z"))).toBe(true);
		expect(isSurgeQuietHour(new Date("2026-12-01T14:30:00Z"))).toBe(false);
		expect(isSurgeQuietHour(new Date("2026-12-01T18:00:00Z"))).toBe(true);
		// Saturday 5 December 2026.
		expect(isSurgeQuietHour(new Date("2026-12-05T18:00:00Z"))).toBe(false);
		expect(isSurgeQuietHour(new Date("2026-12-05T07:00:00Z"))).toBe(true);
		expect(isSurgeQuietHour(new Date("2026-12-01T02:00:00Z"))).toBe(false);
	});

	test("30 minutes between any two events, across midnight too, so none overlap", () => {
		const all = days(200).flatMap((day) => surgesForDay(day));
		expect(gapsHold(all)).toBe(true);
	});

	test("an event turned off plans none, and counts and lengths follow the settings", () => {
		const config = {
			...DEFAULT_SURGE_CONFIG,
			double_xp: { enabled: true, minutes: 10, perDay: 3 },
			overcharge: { enabled: false, minutes: 15, perDay: 4 },
		};
		const plan = surgesForDay("2026-12-02", config);
		expect(plan).toHaveLength(3);
		expect(plan.every((surge) => surge.kind === "double_xp")).toBe(true);
		expect(Date.parse(plan[0]!.endsAt) - Date.parse(plan[0]!.startsAt)).toBe(
			10 * MINUTE
		);
	});

	test("a crowded day still keeps every gap", () => {
		const config = {
			...DEFAULT_SURGE_CONFIG,
			double_xp: { enabled: true, minutes: 30, perDay: 24 },
			overcharge: { enabled: true, minutes: 60, perDay: 12 },
		};
		const plan = surgesForDay("2026-12-03", config);
		expect(plan.length).toBeGreaterThan(10);
		expect(gapsHold(plan)).toBe(true);
	});
});

describe("active and next", () => {
	const plan = surgesForDay("2026-11-30");
	const first = plan[0]!;

	test("activeSurge is the event whose window holds now", () => {
		const start = Date.parse(first.startsAt);
		expect(activeSurge(new Date(start))?.id).toBe(first.id);
		expect(activeSurge(new Date(Date.parse(first.endsAt) - 1))?.id).toBe(
			first.id
		);
		expect(activeSurge(new Date(Date.parse(first.endsAt)))).toBeNull();
		expect(activeSurge(new Date(start - 1))).toBeNull();
	});

	test("nextSurges lists what has not started, soonest first, across days", () => {
		const next = nextSurges(new Date(Date.parse(first.startsAt) - 1), 20);
		expect(next).toHaveLength(20);
		expect(next[0]!.id).toBe(first.id);
		const starts = next.map((surge) => Date.parse(surge.startsAt));
		expect([...starts].sort((a, b) => a - b)).toEqual(starts);
		expect(next.some((surge) => surge.id.includes("20261201"))).toBe(true);
		expect(nextSurges(new Date(Date.parse(first.startsAt)), 1)[0]!.id).toBe(
			plan[1]!.id
		);
	});

	test("nextSurges ends when every event is off", () => {
		const off = {
			...DEFAULT_SURGE_CONFIG,
			double_xp: { ...DEFAULT_SURGE_CONFIG.double_xp, enabled: false },
			overcharge: { ...DEFAULT_SURGE_CONFIG.overcharge, enabled: false },
		};
		expect(nextSurges(new Date("2026-11-30T00:00:00Z"), 5, off)).toEqual([]);
	});

	test("the answer: active, and what starts in the next 24 hours", () => {
		const now = new Date(Date.parse(first.startsAt) + MINUTE);
		const answer = surgesAnswer(now);
		expect(answer.active?.id).toBe(first.id);
		expect(answer.now).toBe(now.toISOString());
		expect(
			answer.upcoming.every(
				(surge) => Date.parse(surge.startsAt) > now.getTime()
			)
		).toBe(true);
		expect(
			answer.upcoming.every(
				(surge) => Date.parse(surge.startsAt) <= now.getTime() + DAY
			)
		).toBe(true);
		expect(answer.upcoming.length).toBeGreaterThanOrEqual(10);
		expect(parseSurgesAnswer(JSON.parse(JSON.stringify(answer)))).toEqual(
			answer
		);
		expect(parseSurgesAnswer({ now: 1 })).toBeNull();
	});
});

describe("overrides", () => {
	const day = new Date("2026-11-30T00:00:00Z");
	const plan = surgesForDay(day);

	test("a cancelled event is gone; an extra one is in, and a planned one too close gives way", () => {
		const target = plan[2]!;
		const flash: Surge = {
			endsAt: new Date(
				Date.parse(plan[5]!.startsAt) + 5 * MINUTE
			).toISOString(),
			flash: true,
			id: extraSurgeId("flash", day, 1),
			kind: "double_xp",
			startsAt: plan[5]!.startsAt,
		};
		const timeline = surgeTimeline(
			day,
			new Date(day.getTime() + DAY - 1),
			DEFAULT_SURGE_CONFIG,
			{
				cancelled: [target.id],
				extra: [flash],
			}
		);
		expect(timeline.some((surge) => surge.id === target.id)).toBe(false);
		expect(timeline.some((surge) => surge.id === "flash-20261130-1")).toBe(
			true
		);
		expect(timeline.some((surge) => surge.id === plan[5]!.id)).toBe(false);
		expect(gapsHold(timeline)).toBe(true);
		expect(
			findSurge("flash-20261130-1", day, DEFAULT_SURGE_CONFIG, {
				cancelled: [],
				extra: [flash],
			})?.flash
		).toBe(true);
		expect(findSurge(plan[0]!.id, day)?.startsAt).toBe(plan[0]!.startsAt);
		expect(findSurge("dxp-20261130-99", day)).toBeNull();
		expect(findSurge("bad id", day)).toBeNull();
	});

	test("a clash names the event in the way", () => {
		const near: Surge = { ...plan[0]!, id: "admin-20261130-1" };
		expect(surgeClashProblem(near, plan)).toContain("minutes apart");
		const far: Surge = {
			endsAt: "2026-11-29T12:05:00.000Z",
			flash: true,
			id: "admin-20261129-1",
			kind: "double_xp",
			startsAt: "2026-11-29T12:00:00.000Z",
		};
		expect(surgeClashProblem(far, plan)).toBeNull();
	});
});

describe("settings", () => {
	test("the default is valid, and broken edits are named", () => {
		expect(surgeConfigProblem(DEFAULT_SURGE_CONFIG)).toBeNull();
		expect(
			surgeConfigProblem({
				...DEFAULT_SURGE_CONFIG,
				double_xp: { enabled: true, minutes: 0, perDay: 8 },
			})
		).toContain("minutes");
		expect(
			surgeConfigProblem({
				...DEFAULT_SURGE_CONFIG,
				overcharge: { enabled: true, minutes: 15, perDay: 99 },
			})
		).toContain("a day");
		expect(
			surgeConfigProblem({ ...DEFAULT_SURGE_CONFIG, weekdayWeights: [1, 2] })
		).toContain("24");
		expect(
			surgeConfigProblem({
				...DEFAULT_SURGE_CONFIG,
				weekendWeights: Array(24).fill(0),
			})
		).toContain("above 0");
		expect(
			surgeConfigProblem({
				...DEFAULT_SURGE_CONFIG,
				flash: { enabled: "yes", perDay: 1 },
			})
		).toContain("Flash");
	});

	test("a stored config fills in what is missing, and a broken one falls back", () => {
		expect(normalizeSurgeConfig(null)).toEqual(DEFAULT_SURGE_CONFIG);
		expect(
			normalizeSurgeConfig({ double_xp: { perDay: 4 } }).double_xp
		).toEqual({ enabled: true, minutes: 5, perDay: 4 });
		expect(normalizeSurgeConfig({ weekdayWeights: "x" })).toEqual(
			DEFAULT_SURGE_CONFIG
		);
	});
});
