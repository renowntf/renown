import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";

import { dayOptionsFor } from "./birthday-view-file";
import { TfDropdown } from "./tf-dropdown";
import {
	type DropState,
	dropdownKey,
	movedIndex,
	openingIndex,
	typeaheadIndex,
	typedCharacter,
} from "./tf-dropdown-keys";
import {
	dayInMonth,
	daysInMonth,
	dropdownSections,
} from "./tf-dropdown-sections";

// The one dropdown of renown.tf (tf-dropdown.tsx) stands in for the browser's
// select everywhere, so its keys have to do what a select's keys do.

const closed: DropState = { active: 0, chosen: 2, count: 5, open: false };
const open: DropState = { active: 2, chosen: 2, count: 5, open: true };

describe("dropdown keys", () => {
	test("arrows, Home, End and the page keys move inside the list", () => {
		expect(movedIndex("ArrowDown", 2, 4)).toBe(3);
		expect(movedIndex("ArrowDown", 4, 4)).toBe(4);
		expect(movedIndex("ArrowUp", 0, 4)).toBe(0);
		expect(movedIndex("Home", 3, 4)).toBe(0);
		expect(movedIndex("End", 1, 4)).toBe(4);
		expect(movedIndex("PageDown", 3, 30)).toBe(13);
		expect(movedIndex("PageUp", 3, 30)).toBe(0);
		expect(movedIndex("a", 3, 30)).toBeNull();
	});

	test("a closed list opens on the chosen option, else the first", () => {
		expect(openingIndex(closed)).toBe(2);
		expect(openingIndex({ ...closed, chosen: -1 })).toBe(0);
		for (const key of ["ArrowDown", "ArrowUp", "Enter", " "]) {
			const step = dropdownKey(closed, key);
			expect(step).toMatchObject({ active: 2, handled: true, open: true });
			expect(step.pick).toBeNull();
		}
	});

	test("an open list moves with the arrows and picks with Enter or Space", () => {
		expect(dropdownKey(open, "ArrowDown")).toMatchObject({
			active: 3,
			handled: true,
			open: true,
			pick: null,
		});
		for (const key of ["Enter", " "]) {
			expect(dropdownKey({ ...open, active: 4 }, key)).toMatchObject({
				handled: true,
				open: false,
				pick: 4,
			});
		}
	});

	test("Escape closes the list and keeps the dialog around it open", () => {
		expect(dropdownKey(open, "Escape")).toMatchObject({
			handled: true,
			open: false,
			pick: null,
			stop: true,
		});
		// A closed dropdown leaves Escape to the dialog.
		expect(dropdownKey(closed, "Escape")).toMatchObject({
			handled: false,
			stop: false,
		});
	});

	test("Tab leaves without picking and without being swallowed", () => {
		expect(dropdownKey(open, "Tab")).toMatchObject({
			handled: false,
			open: false,
			pick: null,
		});
	});

	test("an empty list takes no key", () => {
		expect(dropdownKey({ ...closed, count: 0 }, "ArrowDown")).toMatchObject({
			handled: false,
			open: false,
		});
	});
});

describe("type to jump", () => {
	const months = ["January", "February", "March", "April", "May", "June"];

	test("a word finds the first option that starts with it", () => {
		expect(typeaheadIndex(months, "f", -1)).toBe(1);
		expect(typeaheadIndex(months, "ma", 0)).toBe(2);
		expect(typeaheadIndex(months, "may", 2)).toBe(4);
		expect(typeaheadIndex(months, "x", 0)).toBe(-1);
		expect(typeaheadIndex([], "a", 0)).toBe(-1);
	});

	test("one letter typed again steps through its options and wraps", () => {
		expect(typeaheadIndex(months, "m", 0)).toBe(2);
		expect(typeaheadIndex(months, "mm", 2)).toBe(4);
		expect(typeaheadIndex(months, "mmm", 4)).toBe(2);
	});

	test("Space types only in the middle of a word", () => {
		const key = (value: string) => ({
			altKey: false,
			ctrlKey: false,
			key: value,
			metaKey: false,
		});
		expect(typedCharacter(key("a"))).toBe("a");
		expect(typedCharacter(key(" "))).toBeNull();
		expect(typedCharacter(key(" "), true)).toBe(" ");
		expect(typedCharacter(key("Enter"))).toBeNull();
		expect(typedCharacter({ ...key("a"), ctrlKey: true })).toBeNull();
	});
});

describe("birthday days follow the month", () => {
	test("each month holds its own days; February keeps the 29th", () => {
		expect(daysInMonth(1)).toBe(31);
		expect(daysInMonth(2)).toBe(29);
		expect(daysInMonth(4)).toBe(30);
		expect(daysInMonth(12)).toBe(31);
		expect(dayOptionsFor(2)).toHaveLength(29);
		expect(dayOptionsFor(6).at(-1)).toEqual({ label: "30", value: "30" });
	});

	test("a day past the month's end falls back to its last day", () => {
		expect(dayInMonth(31, 4)).toBe(30);
		expect(dayInMonth(31, 2)).toBe(29);
		expect(dayInMonth(15, 2)).toBe(15);
		expect(dayInMonth(0, 5)).toBe(1);
	});
});

describe("dropdown groups", () => {
	test("options are cut into runs of one group, in order", () => {
		const sections = dropdownSections([
			{ group: "Damage", label: "Damage dealt", value: "a" },
			{ group: "Damage", label: "Tank damage", value: "b" },
			{ group: "Support", label: "Healing", value: "c" },
			{ label: "Loose", value: "d" },
		]);
		expect(sections.map((section) => section.group)).toEqual([
			"Damage",
			"Support",
			null,
		]);
		expect(sections[0]?.items.map((item) => item.index)).toEqual([0, 1]);
		expect(sections[1]?.first).toBe(2);
	});
});

describe("dropdown on a phone", () => {
	test("every list row, the compact one too, is a 44px touch target", async () => {
		const css = await Bun.file(
			new URL("../../styles/tf-dropdown.css", import.meta.url)
		).text();
		const phone = css.slice(css.indexOf("@media (max-width: 520px)"));
		expect(phone).toContain('.tf-drop--sm .tf-drop__list li[role="option"]');
		expect(phone).toContain("min-height: 44px");
	});
});

describe("dropdown markup", () => {
	const options = [
		{ label: "Europe", value: "eu" },
		{ label: "Asia", value: "asia" },
	];

	test("the box is a combobox named by its label and its value", () => {
		const html = renderToStaticMarkup(
			<TfDropdown
				label="Where do you play?"
				onChange={() => undefined}
				options={options}
				value="asia"
			/>
		);
		expect(html).toContain('role="combobox"');
		expect(html).toContain('aria-haspopup="listbox"');
		expect(html).toContain('aria-expanded="false"');
		expect(html).toContain("Where do you play?");
		expect(html).toContain(">Asia<");
		expect(html).not.toContain("<select");
	});

	test("with nothing picked the box shows its empty words", () => {
		const html = renderToStaticMarkup(
			<TfDropdown
				emptyLabel="Pick a region"
				label="Where do you play?"
				onChange={() => undefined}
				options={options}
				value={null}
			/>
		);
		expect(html).toContain("Pick a region");
		expect(html).toContain("is-empty");
	});
});
