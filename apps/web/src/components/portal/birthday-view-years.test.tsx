import { beforeAll, describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import type * as NewsWireModule from "../shell/news-wire";
import type { TfBirthday as TfBirthdayType } from "./birthday-view-years";

// The Gifts tab's banner for Team Fortress's birthday and the wire's line.
// The party on 24 August is the first Team Fortress's (1996); players count
// TF2 from 10 October 2007, so neither may read as a bare "turns 31".

/** "Team Fortress turns 31", which players read as TF2's age. */
const BARE_AGE = /Team Fortress turns \d/;
/** "Happy 31st birthday", the same misreading during the party. */
/** A zero or negative age in a line. */
const NO_AGE = /(^|\s)(-\d+|0) (year|on)/;
/** Dates a dead clock battery or a wrong PC clock can give. */
const BROKEN_CLOCKS = [
	"1970-01-01T00:00:00Z",
	"2001-01-01T00:00:00Z",
	"2007-08-24T00:00:00Z",
	"2008-08-24T00:00:00Z",
];
const NUMBERED_BIRTHDAY = /Happy \d+(st|nd|rd|th) birthday/;

let TfBirthday: typeof TfBirthdayType;
let wire: typeof NewsWireModule;

beforeAll(async () => {
	// The web env needs an API address to load.
	process.env.NEXT_PUBLIC_SERVER_URL = "http://localhost:8787";
	({ TfBirthday } = await import("./birthday-view-years"));
	wire = await import("../shell/news-wire");
}, 30_000);

/** The banner's text, tags dropped. */
function bannerText(now: string): string {
	return renderToStaticMarkup(<TfBirthday now={new Date(now)} />)
		.replace(/<[^>]+>/g, " ")
		.replace(/&#x27;/g, "'")
		.replace(/\s+/g, " ")
		.trim();
}

describe("Team Fortress's birthday banner", () => {
	test("before the 2027 party it names both games and both ages", () => {
		const text = bannerText("2026-12-08T07:00:00Z");
		expect(text).toContain("24 August");
		expect(text).toContain("2027 on every server");
		expect(text).toContain("Team Fortress's birthday");
		expect(text).toContain(
			"31 years since the first Team Fortress, 24 August 1996. Team Fortress 2 turns 20 on 10 October."
		);
		expect(text).not.toMatch(BARE_AGE);
	});

	test("during the party it wishes Team Fortress a happy birthday, no bare age", () => {
		const text = bannerText("2027-08-24T12:00:00Z");
		expect(text).toContain("Today on every server");
		expect(text).toContain("Happy birthday, Team Fortress!");
		expect(text).not.toMatch(NUMBERED_BIRTHDAY);
		expect(text).toContain("Team Fortress 2 turns 20 on 10 October.");
	});

	test("after the 2027 party it moves on to 2028", () => {
		const text = bannerText("2027-08-26T00:00:00Z");
		expect(text).toContain("2028 on every server");
		expect(text).toContain(
			"32 years since the first Team Fortress, 24 August 1996. Team Fortress 2 turns 21 on 10 October."
		);
	});
});

describe("a wrong clock", () => {
	test("the banner and the wire render with no zero or negative age", () => {
		for (const iso of BROKEN_CLOCKS) {
			const text = bannerText(iso);
			expect(text).toContain("24 August 1996");
			expect(text).not.toMatch(NO_AGE);
			const on = wire.tfBirthdayOn(Date.parse(iso), false);
			expect(on.line).not.toBeNull();
			expect(on.line ?? "").not.toMatch(NO_AGE);
		}
		expect(bannerText("2007-08-24T00:00:00Z")).toContain(
			"Happy birthday, Team Fortress! 11 years since the first Team Fortress, 24 August 1996. A three-day"
		);
		expect(bannerText("1970-01-01T00:00:00Z")).toContain(
			"The first Team Fortress came out on 24 August 1996."
		);
	});
});

describe("Team Fortress's birthday on the wire", () => {
	test("the party's line names both games and its last day", () => {
		const on = wire.tfBirthdayOn(Date.parse("2027-08-24T12:00:00Z"), false);
		expect(on).toEqual({
			line: "Team Fortress's birthday. 31 years since the first Team Fortress, 24 August 1996. Team Fortress 2 turns 20 on 10 October. Party hats on every server until 25 August",
			on: true,
		});
	});

	test("off outside the party, with no line before the clock is known", () => {
		expect(
			wire.tfBirthdayOn(Date.parse("2027-09-01T00:00:00Z"), false).on
		).toBe(false);
		expect(wire.tfBirthdayOn(null, false)).toEqual({ line: null, on: false });
	});
});
