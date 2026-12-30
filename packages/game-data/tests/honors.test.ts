import { describe, expect, test } from "bun:test";

import {
	awardHonors,
	DEFAULT_TUNABLES,
	formatHonorValue,
	HONOR_CATCH_UP_DAYS,
	HONOR_RULES,
	HONORS,
	type HonorEntry,
	type HonorHolder,
	honorById,
	honorDayRange,
	honorDaysToSettle,
	honorsHeldBy,
	honorXpPercent,
	parseHonors,
	WARLORDS,
} from "../src/index";

// Honours (honors.ts). Example data only: the mercs and numbers are made up.

const DAY = "2026-12-29";
const RULES = { minMercs: 3, warlordKeepDays: 7 };

let clock = 0;
function entry(
	steamId: string,
	counts: HonorEntry["counts"],
	region: HonorEntry["region"] = "eu-central"
): HonorEntry {
	clock += 1000;
	return { at: clock, counts, displayName: `Merc ${steamId}`, region, steamId };
}

/** Three mercs in Europe, "a" the best of them. */
const field = () => [
	entry("a", { points: 300, robots: 50 }),
	entry("b", { points: 200, robots: 40 }),
	entry("c", { points: 100, robots: 45 }),
];

const holderOf = (holders: readonly HonorHolder[], id: string) =>
	holders.find((holder) => holder.honorId === id);

const warlord = (steamId: string, wonOn: string): HonorHolder => ({
	displayName: `Merc ${steamId}`,
	honorId: "warlord-eu-central",
	steamId,
	value: 999,
	wonOn,
});

describe("Honours", () => {
	test("every honour has its own id and title", () => {
		expect(new Set(HONORS.map((honor) => honor.id)).size).toBe(HONORS.length);
		expect(new Set(HONORS.map((honor) => honor.title)).size).toBe(
			HONORS.length
		);
		expect(HONORS.slice(0, WARLORDS.length)).toEqual([...WARLORDS]);
	});

	test("the most of the day wins, added up over the merc's runs", () => {
		const holders = awardHonors(
			DAY,
			[...field(), entry("c", { robots: 10 })],
			[],
			RULES
		);
		expect(holderOf(holders, "scrap-king")).toEqual({
			displayName: "Merc c",
			honorId: "scrap-king",
			steamId: "c",
			value: 55,
			wonOn: DAY,
		});
		expect(holderOf(holders, "warlord-eu-central")?.steamId).toBe("a");
	});

	test("the waves of one Expedition are a best, not a sum", () => {
		const holders = awardHonors(
			DAY,
			[
				entry("a", { expeditionWaves: 20 }),
				entry("a", { expeditionWaves: 20 }),
				entry("b", { expeditionWaves: 31 }),
				entry("c", {}),
			],
			[],
			RULES
		);
		expect(holderOf(holders, "last-mann-standing")).toMatchObject({
			steamId: "b",
			value: 31,
		});
	});

	test("an empty day and a day with too few mercs give no title", () => {
		expect(awardHonors(DAY, [], [], RULES)).toEqual([]);
		expect(awardHonors(DAY, field().slice(0, 2), [], RULES)).toEqual([]);
	});

	test("nobody did it: no title, however many mercs played", () => {
		expect(
			holderOf(awardHonors(DAY, field(), [], RULES), "most-gifted")
		).toBeUndefined();
	});

	test("a region is counted by itself", () => {
		const holders = awardHonors(
			DAY,
			[...field(), entry("d", { points: 9000 }, "us-east")],
			[],
			RULES
		);
		expect(holderOf(holders, "warlord-us-east")).toBeUndefined();
		expect(holderOf(holders, "warlord-eu-central")?.steamId).toBe("a");
	});

	test("a server with no region counts for no Warlord", () => {
		const entries = field().map((row) => ({ ...row, region: null }));
		const holders = awardHonors(DAY, entries, [], RULES);
		expect(holders.some((held) => held.honorId.startsWith("warlord-"))).toBe(
			false
		);
		expect(holderOf(holders, "scrap-king")?.steamId).toBe("a");
	});

	test("a Warlord is beaten on a full day and stays on a quiet one", () => {
		const before = [warlord("z", "2026-12-28")];
		expect(
			holderOf(awardHonors(DAY, field(), before, RULES), "warlord-eu-central")
				?.steamId
		).toBe("a");
		expect(awardHonors(DAY, [], before, RULES)).toEqual(before);
	});

	test("an unbeaten Warlord goes after the keep days", () => {
		expect(
			awardHonors(DAY, [], [warlord("z", "2026-12-22")], RULES)
		).toHaveLength(1);
		expect(awardHonors(DAY, [], [warlord("z", "2026-12-21")], RULES)).toEqual(
			[]
		);
	});

	test("a daily honour does not stay", () => {
		const before = [{ ...warlord("z", "2026-12-28"), honorId: "scrap-king" }];
		expect(awardHonors(DAY, [], before, RULES)).toEqual([]);
	});

	test("a tie goes to the holder, then to who was first", () => {
		const tied = [
			entry("a", { points: 100 }),
			entry("b", { points: 100 }),
			entry("c", { points: 1 }),
		];
		expect(
			holderOf(awardHonors(DAY, tied, [], RULES), "warlord-eu-central")?.steamId
		).toBe("a");
		expect(
			holderOf(
				awardHonors(DAY, tied, [warlord("b", "2026-12-28")], RULES),
				"warlord-eu-central"
			)?.steamId
		).toBe("b");
	});

	test("the order of the rows does not change the result", () => {
		const entries = field();
		expect(awardHonors(DAY, [...entries].reverse(), [], RULES)).toEqual(
			awardHonors(DAY, entries, [], RULES)
		);
	});
});

describe("Honour days", () => {
	test("a day is settled ten minutes after it ends", () => {
		expect(
			honorDaysToSettle("2026-12-28", Date.parse("2026-12-30T00:09:59Z"))
		).toEqual([]);
		expect(
			honorDaysToSettle("2026-12-28", Date.parse("2026-12-30T00:10:00Z"))
		).toEqual([DAY]);
	});

	test("the first time settles one day, a gap catches up in order", () => {
		const now = Date.parse("2026-12-30T12:00:00Z");
		expect(honorDaysToSettle(null, now)).toEqual([DAY]);
		expect(honorDaysToSettle("2026-12-26", now)).toEqual([
			"2026-12-27",
			"2026-12-28",
			DAY,
		]);
		expect(honorDaysToSettle("2026-10-01", now)).toHaveLength(
			HONOR_CATCH_UP_DAYS
		);
		expect(honorDaysToSettle(DAY, now)).toEqual([]);
		// A clock that went back settles nothing.
		expect(honorDaysToSettle("2027-01-05", now)).toEqual([]);
	});

	test("a day runs from midnight to midnight UTC", () => {
		expect(honorDayRange("2026-12-31")).toEqual({
			end: new Date("2027-01-01T00:00:00Z"),
			start: new Date("2026-12-31T00:00:00Z"),
		});
	});
});

describe("Honour perk", () => {
	const holders = [
		{ ...warlord("a", DAY), honorId: "scrap-king" },
		{ ...warlord("a", DAY), honorId: "moneybags" },
		warlord("a", DAY),
	];

	test("percents add up to the cap", () => {
		const held = honorsHeldBy(holders, "a");
		expect(held.map((honor) => honor.id)).toEqual([
			"warlord-eu-central",
			"scrap-king",
			"moneybags",
		]);
		expect(honorXpPercent(held, HONOR_RULES)).toBe(HONOR_RULES.xpCapPercent);
		expect(honorXpPercent(held.slice(1, 2), HONOR_RULES)).toBe(5);
		expect(honorXpPercent([], HONOR_RULES)).toBe(0);
		expect(honorsHeldBy(holders, "b")).toEqual([]);
	});

	test("the site leaves out what is no holder", () => {
		const answer = {
			day: DAY,
			endsAt: "2026-12-31T00:10:00.000Z",
			holders,
			warlordXpPercent: 10,
			xpCapPercent: 15,
			xpPercent: 5,
		};
		expect(parseHonors(answer)).toEqual(answer);
		expect(
			parseHonors({
				...answer,
				holders: [...holders, null, { ...holders[0], honorId: "no-such" }],
			})
		).toEqual(answer);
		expect(parseHonors(null)).toBeNull();
		expect(parseHonors({ error: "Not found" })).toBeNull();
	});

	test("Admin starts from the built-in numbers", () => {
		expect(DEFAULT_TUNABLES.honors).toEqual(HONOR_RULES);
	});

	test("numbers for people", () => {
		const text = (id: string, value: number) => {
			const honor = honorById(id);
			return honor ? formatHonorValue(honor, value) : null;
		};
		expect(text("scrap-king", 1412)).toBe("1,412 robots destroyed");
		expect(text("last-mann-standing", 37)).toBe(
			"37 waves cleared in one Expedition"
		);
	});
});
