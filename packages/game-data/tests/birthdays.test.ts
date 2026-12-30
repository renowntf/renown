import { describe, expect, test } from "bun:test";

import {
	BIRTHDAY_FIFTH_TITLE,
	BIRTHDAY_KEEPSAKES,
	birthdayGifts,
	birthdayIn,
	birthdayWeek,
	CAKE_SLICES,
	CAKE_WHOLE_NAMEPLATE,
	CAKE_WRAP_PAPERS,
	CAKE_WRAPS,
	cakeXp,
	cleanBirthday,
	cleanCakeWrap,
	cosmeticItem,
	daysToBirthday,
	formatBirthday,
	giftState,
	isBirthdayWeek,
	isTradableCosmetic,
	isWrapped,
	tfBirthdayParty,
	wrappedSlices,
} from "../src/index";

const at = (iso: string) => new Date(iso);

describe("birthday dates", () => {
	test("only real month and day pairs are kept", () => {
		expect(cleanBirthday({ day: 14, month: 3 })).toEqual({ day: 14, month: 3 });
		expect(cleanBirthday({ day: 29, month: 2 })).toEqual({ day: 29, month: 2 });
		expect(cleanBirthday({ day: 30, month: 2 })).toBeNull();
		expect(cleanBirthday({ day: 31, month: 4 })).toBeNull();
		expect(cleanBirthday({ day: 0, month: 1 })).toBeNull();
		expect(cleanBirthday({ day: 1, month: 13 })).toBeNull();
		expect(cleanBirthday({ day: 1.5, month: 1 })).toBeNull();
		expect(cleanBirthday({ day: "1", month: 1 })).toBeNull();
		expect(cleanBirthday(null)).toBeNull();
	});

	test("no year is ever stored", () => {
		expect(
			Object.keys(cleanBirthday({ day: 2, month: 5, year: 1990 }) ?? {})
		).toEqual(["day", "month"]);
	});

	test("a leap-day birthday falls on 28 February in other years", () => {
		const leap = { day: 29, month: 2 };
		expect(birthdayIn(leap, 2028).toISOString()).toBe(
			"2028-02-29T00:00:00.000Z"
		);
		expect(birthdayIn(leap, 2027).toISOString()).toBe(
			"2027-02-28T00:00:00.000Z"
		);
	});

	test("formats as day and month", () => {
		expect(formatBirthday({ day: 24, month: 8 })).toBe("24 August");
	});
});

describe("birthday week", () => {
	const march = { day: 14, month: 3 };

	test("opens the day before and closes seven days after", () => {
		const week = birthdayWeek(march, at("2027-01-10T00:00:00Z"));
		expect(week.opensAt).toBe("2027-03-13T00:00:00.000Z");
		expect(week.closesAt).toBe("2027-03-21T00:00:00.000Z");
		expect(week.year).toBe(2027);
	});

	test("is on inside the week and off outside it", () => {
		expect(isBirthdayWeek(march, at("2027-03-12T23:59:59Z"))).toBe(false);
		expect(isBirthdayWeek(march, at("2027-03-13T00:00:00Z"))).toBe(true);
		expect(isBirthdayWeek(march, at("2027-03-20T23:59:59Z"))).toBe(true);
		expect(isBirthdayWeek(march, at("2027-03-21T00:00:00Z"))).toBe(false);
		expect(isBirthdayWeek(null, at("2027-03-14T00:00:00Z"))).toBe(false);
	});

	test("after the week, the next one is next year", () => {
		expect(birthdayWeek(march, at("2027-03-22T00:00:00Z")).year).toBe(2028);
	});

	test("a late-December week runs into January", () => {
		const week = birthdayWeek(
			{ day: 30, month: 12 },
			at("2027-01-03T12:00:00Z")
		);
		expect(week.year).toBe(2026);
		expect(
			isBirthdayWeek({ day: 30, month: 12 }, at("2027-01-03T12:00:00Z"))
		).toBe(true);
	});

	test("an early-January week opens on 31 December", () => {
		expect(
			isBirthdayWeek({ day: 1, month: 1 }, at("2026-12-31T06:00:00Z"))
		).toBe(true);
	});

	test("counts days to the birthday", () => {
		expect(daysToBirthday(march, at("2027-03-10T00:00:00Z"))).toBe(4);
		expect(daysToBirthday(march, at("2027-03-14T08:00:00Z"))).toBe(0);
		expect(daysToBirthday(march, at("2027-03-17T08:00:00Z"))).toBe(0);
	});
});

describe("gift crate", () => {
	const march = { day: 14, month: 3 };

	test("waits, is ready in the week, and stays opened", () => {
		expect(giftState({ birthday: null, openedAt: null })).toBe("none");
		expect(
			giftState({ birthday: march, openedAt: null }, at("2027-02-01T00:00:00Z"))
		).toBe("waiting");
		expect(
			giftState({ birthday: march, openedAt: null }, at("2027-03-14T00:00:00Z"))
		).toBe("ready");
		expect(
			giftState(
				{ birthday: march, openedAt: "2027-03-14T09:00:00Z" },
				at("2027-03-15T00:00:00Z")
			)
		).toBe("opened");
	});

	test("last year's opening does not count for this year", () => {
		expect(
			giftState(
				{ birthday: march, openedAt: "2026-03-14T09:00:00Z" },
				at("2027-03-14T00:00:00Z")
			)
		).toBe("ready");
	});

	test("each of the first five birthdays has its own keepsake", () => {
		const ids = BIRTHDAY_KEEPSAKES.map((gift) => gift.id);
		expect(new Set(ids).size).toBe(5);
		for (const [index, keepsake] of BIRTHDAY_KEEPSAKES.entries()) {
			expect(birthdayGifts(index + 1)[0]).toEqual(keepsake);
		}
	});

	test("every keepsake is an item of the catalog, earned by its gift", () => {
		for (const { id, what } of [
			...BIRTHDAY_KEEPSAKES,
			BIRTHDAY_FIFTH_TITLE,
			CAKE_WHOLE_NAMEPLATE,
		]) {
			const item = cosmeticItem(id);
			expect(item).toMatchObject({
				blurb: what,
				id,
				source: { kind: "earned", rule: { itemId: id, type: "rewardGrant" } },
			});
			expect([id, item && isTradableCosmetic(item)]).toEqual([id, false]);
		}
	});

	test("the fifth adds a title, later years only the yearly gifts", () => {
		expect(birthdayGifts(5).some((gift) => gift.kind === "title")).toBe(true);
		expect(birthdayGifts(6).map((gift) => gift.kind)).toEqual([
			"boost",
			"bars",
		]);
		expect(birthdayGifts(0)).toEqual(birthdayGifts(1));
	});

	test("nothing in a crate is a combat item", () => {
		for (let nth = 1; nth <= 6; nth += 1) {
			for (const gift of birthdayGifts(nth)) {
				expect(gift.what).not.toMatch(/damage|health|ammo|speed/i);
			}
		}
	});
});

describe("cake", () => {
	test("pays per slice and a bonus for a whole cake", () => {
		expect(cakeXp(0)).toBe(0);
		expect(cakeXp(3)).toBe(300);
		expect(cakeXp(CAKE_SLICES)).toBe(1300);
		expect(cakeXp(20)).toBe(1300);
		expect(cakeXp(-1)).toBe(0);
	});
});

describe("Team Fortress birthday", () => {
	test("the party runs 23 to 25 August UTC", () => {
		expect(tfBirthdayParty(at("2027-08-22T23:59:59Z")).active).toBe(false);
		expect(tfBirthdayParty(at("2027-08-23T00:00:00Z")).active).toBe(true);
		expect(tfBirthdayParty(at("2027-08-25T23:59:59Z")).active).toBe(true);
		expect(tfBirthdayParty(at("2027-08-26T00:00:00Z")).active).toBe(false);
	});

	test("states both ages for this party, or the next one", () => {
		const next = tfBirthdayParty(at("2026-11-29T00:00:00Z"));
		expect(next.year).toBe(2027);
		expect(next.ages.firstTf.age).toBe(31);
		expect(next.ages.tf2.age).toBe(20);
		const now = tfBirthdayParty(at("2026-08-24T00:00:00Z"));
		expect(now.year).toBe(2026);
		expect(now.ages.firstTf.age).toBe(30);
		expect(now.ages.tf2.age).toBe(19);
		expect(now.lastDay).toBe("25 August");
		expect(tfBirthdayParty(at("2027-01-01T00:00:00Z")).startsAt).toBe(
			"2027-08-23T00:00:00.000Z"
		);
	});
});

describe("gift wrap on cake", () => {
	test("every paper has a name, and only ours are kept", () => {
		for (const wrap of CAKE_WRAPS) {
			expect(CAKE_WRAP_PAPERS[wrap].label.length).toBeGreaterThan(0);
			expect(cleanCakeWrap(wrap)).toBe(wrap);
		}
		expect(cleanCakeWrap("tartan")).toBeNull();
		expect(cleanCakeWrap(undefined)).toBeNull();
		expect(cleanCakeWrap(3)).toBeNull();
	});

	test("a parcel is wrapped until it is opened; old slices never were", () => {
		const closed = { unwrappedAt: null, wrap: "blu" as const };
		const opened = {
			unwrappedAt: "2027-03-14T09:00:00.000Z",
			wrap: "blu" as const,
		};
		const old = { unwrappedAt: null, wrap: null };
		expect(isWrapped(closed)).toBe(true);
		expect(isWrapped(opened)).toBe(false);
		expect(isWrapped(old)).toBe(false);
		expect(wrappedSlices([closed, opened, old, closed])).toBe(2);
	});
});
