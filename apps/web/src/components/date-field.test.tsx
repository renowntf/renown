/// <reference types="bun" />

import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Glob } from "bun";
import { renderToStaticMarkup } from "react-dom/server";

import { fromZoneInput, toZoneInput } from "@/lib/time-zone/format";

import { DateField } from "./date-field";
import {
	calendarDay,
	dateWords,
	dayOfCalendar,
	readClock,
	readDate,
	withDay,
} from "./date-field-text";

const day = (text: string) => readDate(text, { time: false, value: "" });
const moment = (text: string, value = "") =>
	readDate(text, { time: true, value });

describe("a typed date", () => {
	test("is read the ways people write one", () => {
		for (const text of [
			"25 Dec 2026",
			" 25 december 2026 ",
			"Dec 25 2026",
			"December 25, 2026",
			"2026-12-25",
		]) {
			expect(day(text)).toBe("2026-12-25");
		}
		expect(day("1 Sept 2026")).toBe("2026-09-01");
	});

	test("that is no day of the calendar is not read", () => {
		for (const text of ["31 Feb 2026", "2026-13-01", "25 Foo 2026", "soon"]) {
			expect(day(text)).toBeNull();
		}
		// Which one is the month? It does not guess.
		expect(day("03/04/2026")).toBeNull();
	});

	test("has its time behind it, else it keeps the one it had", () => {
		expect(moment("25 Dec 2026, 9:00")).toBe("2026-12-25T09:00");
		expect(moment("2026-12-25T21:30")).toBe("2026-12-25T21:30");
		expect(moment("Dec 25 2026 9:30 pm")).toBe("2026-12-25T21:30");
		expect(moment("25 Dec 2026", "2026-12-01T18:45")).toBe("2026-12-25T18:45");
		expect(moment("25 Dec 2026")).toBe("2026-12-25T00:00");
		expect(moment("25 Dec 2026, 25:00")).toBeNull();
		expect(day("25 Dec 2026, 09:00")).toBeNull();
	});

	test("a time alone", () => {
		expect(readClock("9:05")).toBe("09:05");
		expect(readClock("12:00 am")).toBe("00:00");
		expect(readClock("12:00 PM")).toBe("12:00");
		expect(readClock("13:00 pm")).toBeNull();
		expect(readClock("9")).toBeNull();
	});
});

describe("the value of a date field", () => {
	test("is what its words say, both ways", () => {
		for (const value of ["2026-12-25", "2027-01-01", "2028-02-29"]) {
			expect(day(dateWords(value))).toBe(value);
			expect(dayOfCalendar(calendarDay(value) as Date)).toBe(value);
		}
		const value = "2026-12-05T09:00";
		expect(dateWords(value)).toBe("5 Dec 2026, 09:00");
		expect(moment(dateWords(value))).toBe(value);
		expect(dateWords("")).toBe("");
		expect(calendarDay("")).toBeUndefined();
	});

	test("a picked day keeps the time", () => {
		expect(withDay("2026-12-25", "2026-12-01T18:45", true)).toBe(
			"2026-12-25T18:45"
		);
		expect(withDay("2026-12-25", "2026-12-01", false)).toBe("2026-12-25");
	});

	test("the stored time and its zone stay what they were", () => {
		const stored = "2026-12-25T14:00:00.000Z";
		const zone = "America/New_York";
		const words = dateWords(toZoneInput(stored, zone));
		expect(words).toBe("25 Dec 2026, 09:00");
		expect(fromZoneInput(moment(words) ?? "", zone)).toBe(stored);
	});
});

test("the field shows its words, its name and a button for the calendar", () => {
	const html = renderToStaticMarkup(
		<DateField
			id="ends"
			label="Ends"
			onChange={() => undefined}
			time
			value="2026-12-25T09:00"
		/>
	);
	expect(html).toContain('<label for="ends">Ends</label>');
	expect(html).toContain('value="25 Dec 2026, 09:00"');
	expect(html).toContain('aria-label="Calendar: Ends"');
});

// The browser draws these itself, each in its own way and none in the
// site's look: a date is a DateField, a menu is a TfDropdown.
const BROWSER_DATE =
	/\btype=\{?["'`](?:date|datetime-local|month|time|week)["'`]/;
const BROWSER_MENU = /<select\b/;
const SRC = join(import.meta.dir, "..");

test("no screen uses the browser's own date field or menu", () => {
	const found: string[] = [];
	for (const file of new Glob("**/*.tsx").scanSync({ cwd: SRC })) {
		if (file.includes(".test.")) {
			continue;
		}
		const code = readFileSync(join(SRC, file), "utf8");
		for (const own of [BROWSER_DATE, BROWSER_MENU]) {
			const match = own.exec(code);
			if (match) {
				found.push(`${file}: ${match[0]}`);
			}
		}
	}
	expect(found).toEqual([]);
});
