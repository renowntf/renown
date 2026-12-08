import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import {
	FIRST_TF_RELEASE,
	TF_BIRTHDAY,
	TF2_RELEASE,
	tfBirthdayAges,
} from "../src";

/** "Team Fortress turns 31", which players read as TF2's age. */
const BARE_AGE = /Team Fortress turns \d/;

// The party on 24 August marks the first Team Fortress (1996). Players count
// TF2 from 10 October 2007, so every age names its game.

/** Whole years from a release to a day, counted the long way round. */
function yearsOld(
	release: { day: number; month: number; year: number },
	on: Date
): number {
	const born = Date.UTC(release.year, release.month - 1, release.day);
	let age = on.getUTCFullYear() - release.year;
	const birthday = new Date(born);
	birthday.setUTCFullYear(on.getUTCFullYear());
	if (on.getTime() < birthday.getTime()) {
		age -= 1;
	}
	return age;
}

describe("tfBirthdayAges", () => {
	test("the release dates", () => {
		expect(FIRST_TF_RELEASE).toMatchObject({ day: 24, month: 8, year: 1996 });
		expect(TF2_RELEASE).toMatchObject({ day: 10, month: 10, year: 2007 });
		expect(TF_BIRTHDAY).toEqual({ day: 24, month: 8 });
	});

	test("2027: 31 years since the first Team Fortress, TF2 turns 20", () => {
		const ages = tfBirthdayAges(2027);
		expect(ages.firstTf).toEqual({ age: 31, date: "24 August 1996" });
		expect(ages.tf2).toEqual({
			age: 20,
			birthday: "10 October",
			date: "10 October 2007",
			reached: false,
		});
		expect(ages.line).toBe(
			"31 years since the first Team Fortress, 24 August 1996. Team Fortress 2 turns 20 on 10 October."
		);
	});

	test("the years around 2027", () => {
		const lines: Record<number, string> = {
			2025: "29 years since the first Team Fortress, 24 August 1996. Team Fortress 2 turns 18 on 10 October.",
			2026: "30 years since the first Team Fortress, 24 August 1996. Team Fortress 2 turns 19 on 10 October.",
			2027: "31 years since the first Team Fortress, 24 August 1996. Team Fortress 2 turns 20 on 10 October.",
			2028: "32 years since the first Team Fortress, 24 August 1996. Team Fortress 2 turns 21 on 10 October.",
			2029: "33 years since the first Team Fortress, 24 August 1996. Team Fortress 2 turns 22 on 10 October.",
		};
		for (const [year, line] of Object.entries(lines)) {
			expect(tfBirthdayAges(Number(year)).line).toBe(line);
		}
	});

	test("ages match the calendar from 2008 to 2100", () => {
		for (let year = 2008; year <= 2100; year += 1) {
			const party = new Date(Date.UTC(year, 7, 24));
			const tf2Day = new Date(Date.UTC(year, 9, 10));
			const ages = tfBirthdayAges(year);
			// On the party's day the first Team Fortress has its birthday.
			expect(ages.firstTf.age).toBe(yearsOld(FIRST_TF_RELEASE, party));
			// TF2's age is the one it reaches on 10 October that year, which
			// is still ahead on 24 August, so the line says "turns".
			expect(ages.tf2.age).toBe(yearsOld(TF2_RELEASE, tf2Day));
			expect(yearsOld(TF2_RELEASE, party)).toBe(ages.tf2.age - 1);
			expect(ages.tf2.reached).toBe(false);
			expect(ages.line).toContain(`turns ${ages.tf2.age} on 10 October.`);
			expect(ages.line).not.toContain("turned");
		}
	});

	test("refuses a year before TF2's first birthday", () => {
		expect(() => tfBirthdayAges(2007)).toThrow(RangeError);
		expect(() => tfBirthdayAges(1996)).toThrow(RangeError);
		expect(() => tfBirthdayAges(2027.5)).toThrow(RangeError);
		expect(tfBirthdayAges(2008).tf2.age).toBe(1);
	});

	test("the docs state the same release dates", () => {
		const root = join(import.meta.dir, "..", "..", "..");
		const ages = tfBirthdayAges(2027);
		for (const page of [
			"apps/fumadocs/content/docs/birthdays.mdx",
			"docs/internal/birthdays.md",
		]) {
			const text = readFileSync(join(root, page), "utf8");
			expect(text).toContain(
				`first Team Fortress came out on ${ages.firstTf.date}`
			);
			expect(text).toContain(`Team Fortress 2 on ${ages.tf2.date}`);
			expect(text).not.toMatch(BARE_AGE);
		}
	});
});
