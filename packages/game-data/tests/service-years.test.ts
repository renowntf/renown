import { describe, expect, test } from "bun:test";

import {
	parseServiceBadgeId,
	SERVICE_BADGE_XP,
	serviceBadgeMetal,
	serviceBadgeName,
	serviceStanding,
	serviceStart,
} from "../src/index";

const day = (iso: string) => new Date(`${iso}T12:00:00Z`);
const played = (iso: string) => ({ at: day(iso), source: "played" as const });

describe("years of service", () => {
	test("badge names and metals follow the year", () => {
		expect(serviceBadgeName(1)).toBe("One-Year Club");
		expect(serviceBadgeName(2)).toBe("Two-Year Club");
		expect(serviceBadgeName(12)).toBe("Twelve-Year Club");
		expect(serviceBadgeName(13)).toBe("13-Year Club");
		expect([1, 2, 3, 4, 5, 10].map(serviceBadgeMetal)).toEqual([
			"bronze",
			"silver",
			"gold",
			"gold",
			"australium",
			"australium",
		]);
		expect(parseServiceBadgeId("service-2")).toBe(2);
		expect(parseServiceBadgeId("service-0")).toBeNull();
		expect(parseServiceBadgeId("service-99")).toBeNull();
		expect(parseServiceBadgeId("medal-2")).toBeNull();
	});

	test("no record means no service", () => {
		const standing = serviceStanding(null, day("2026-11-29"));
		expect(standing.since).toBeNull();
		expect(standing.years).toBe(0);
		expect(standing.badges).toEqual([]);
	});

	test("the first day is the earliest valid record", () => {
		const now = day("2026-11-29");
		const start = serviceStart(
			[
				played("2026-03-10"),
				{ at: day("2025-12-01"), source: "enlisted" },
				// Broken dates never count.
				{ at: day("1970-01-01"), source: "played" },
				{ at: day("2027-01-01"), source: "played" },
				{ at: null, source: "played" },
				{ at: new Date("not a date"), source: "played" },
			],
			now
		);
		expect(start?.source).toBe("enlisted");
		expect(start?.at.toISOString().slice(0, 10)).toBe("2025-12-01");
	});

	test("a badge is earned on each anniversary, at 00:00 UTC", () => {
		const start = played("2024-11-30");
		const before = serviceStanding(start, new Date("2026-11-29T23:59:59Z"));
		expect(before.years).toBe(1);
		expect(before.badge?.name).toBe("One-Year Club");
		expect(before.daysToNext).toBe(1);
		expect(before.anniversaryToday).toBe(false);

		const on = serviceStanding(start, new Date("2026-11-30T00:00:00Z"));
		expect(on.years).toBe(2);
		expect(on.anniversaryToday).toBe(true);
		expect(on.daysToNext).toBe(365);
		expect(on.nextAnniversary).toBe("2027-11-30");
		expect(
			on.badges.map((badge) => [badge.id, badge.earnedOn, badge.xp])
		).toEqual([
			["service-1", "2025-11-30", SERVICE_BADGE_XP],
			["service-2", "2026-11-30", SERVICE_BADGE_XP],
		]);
		expect(on.badge).toMatchObject({
			metal: "silver",
			name: "Two-Year Club",
			years: 2,
		});
		expect(on.since).toBe("2024-11-30");
		expect(on.daysServed).toBe(730);
	});

	test("a 29 February first day has its anniversary on 28 February", () => {
		const start = played("2024-02-29");
		expect(serviceStanding(start, day("2025-02-27")).years).toBe(0);
		const standing = serviceStanding(start, day("2025-02-28"));
		expect(standing.years).toBe(1);
		expect(standing.badge?.earnedOn).toBe("2025-02-28");
		expect(serviceStanding(start, day("2028-02-29")).badge?.earnedOn).toBe(
			"2028-02-29"
		);
	});

	test("before the first anniversary the countdown runs", () => {
		const standing = serviceStanding(played("2026-08-01"), day("2026-11-29"));
		expect(standing.years).toBe(0);
		expect(standing.badge).toBeNull();
		expect(standing.nextAnniversary).toBe("2027-08-01");
		expect(standing.daysToNext).toBe(245);
	});
});
