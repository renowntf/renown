import { describe, expect, test } from "bun:test";
import { file } from "bun";
import { renderToStaticMarkup } from "react-dom/server";

import { dayOptionsFor } from "./birthday-view-file";
import { TfDropdown } from "./tf-dropdown";
import {
	type DropState,
	dropdownKey,
	movedIndex,
	openingIndex,
	rowScrollTop,
	typeaheadIndex,
	typedCharacter,
} from "./tf-dropdown-keys";
import {
	dayInMonth,
	daysInMonth,
	dropdownSections,
	openingRows,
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
	test("the list is the menu drawer there, with no phone rules of its own", async () => {
		const css = await file(
			new URL("../../styles/tf-dropdown.css", import.meta.url)
		).text();
		const source = await file(
			new URL("./tf-dropdown.tsx", import.meta.url)
		).text();
		// The rows are the drawer's 52px menu rows (base/drawer.css).
		expect(source).toContain(
			'drawerClassName="rn-drawer--menu tf-drop-drawer"'
		);
		expect(source).toContain('role="menuitemradio"');
		expect(source).toContain("aria-checked={index === chosen}");
		expect(source).toContain("useCredenzaPhone()");
		// The list never shows on a phone, so no phone rule shapes it.
		const phone = css.slice(css.indexOf("@media (max-width: 520px)"));
		expect(phone).not.toContain(".tf-drop__list");
		expect(css).toContain(".tf-drop-drawer__check");
	});

	test("a long list opens with the rows round the chosen one", () => {
		expect(openingRows(420, 200)).toEqual({ from: 180, to: 221 });
		expect(openingRows(420, 0)).toEqual({ from: 0, to: 21 });
		expect(openingRows(420, 419)).toEqual({ from: 399, to: 420 });
		// Nothing picked yet: the drawer opens at its first row.
		expect(openingRows(420, -1)).toEqual({ from: 0, to: 21 });
	});

	test("a short list is whole from the start", () => {
		expect(openingRows(31, 30)).toEqual({ from: 0, to: 31 });
		expect(openingRows(0, -1)).toEqual({ from: 0, to: 0 });
	});

	test("the chosen row starts in the middle of a long drawer", () => {
		// Row 20 of 52px rows in a drawer 300px tall.
		expect(
			rowScrollTop({ bodyHeight: 300, rowHeight: 52, rowTop: 20 * 56 })
		).toBe(20 * 56 - 124);
		// A row near the top leaves the drawer at its start.
		expect(rowScrollTop({ bodyHeight: 300, rowHeight: 52, rowTop: 56 })).toBe(
			0
		);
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
