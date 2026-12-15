import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";

import { SectionTabBar, sheetRows } from "./section-tab-bar";
import type { SectionTab } from "./section-tabs";

function tabs(...ids: string[]): SectionTab[] {
	return ids.map((id) => ({
		icon: <i>{`icon-${id}`}</i>,
		id,
		label: id.toUpperCase(),
		title: `${id} in full`,
	}));
}

const SEVEN = tabs("a", "b", "c", "d", "e", "f", "g");

function bar(activeId: string | null, list: SectionTab[] = SEVEN): string {
	return renderToStaticMarkup(
		<SectionTabBar
			activeId={activeId}
			label="Sections"
			onSelect={() => undefined}
			tabs={list}
		/>
	);
}

/** Each button's opening tag and its text, in order. */
function buttons(html: string): { tag: string; text: string }[] {
	return [...html.matchAll(/(<button[^>]*>)(.*?)<\/button>/g)].map(
		([, tag = "", inner = ""]) => ({ tag, text: inner.replace(/<[^>]*>/g, "") })
	);
}

function attr(tag: string, name: string): string | null {
	return tag.match(new RegExp(`${name}="([^"]*)"`))?.[1] ?? null;
}

/** The bar's own slots, in order: the test id after "secbar-". */
function slots(html: string): string[] {
	return buttons(html)
		.map(({ tag }) => attr(tag, "data-testid") ?? "")
		.filter((id) => id.startsWith("secbar-") && !id.startsWith("secbar-more-"))
		.map((id) => id.replace("secbar-", ""));
}

function current(html: string): string[] {
	return buttons(html)
		.filter(({ tag }) => attr(tag, "aria-current") === "location")
		.map(({ tag }) => attr(tag, "data-testid") ?? "");
}

function moreSlot(html: string) {
	return buttons(html).find(
		({ tag }) => attr(tag, "data-testid") === "secbar-more"
	);
}

describe("SectionTabBar", () => {
	test("gives the first four tabs a slot and the fifth to More", () => {
		expect(slots(bar("a"))).toEqual(["a", "b", "c", "d", "more"]);
	});

	test("has no More when every tab fits", () => {
		expect(slots(bar("a", tabs("a", "b", "c")))).toEqual(["a", "b", "c"]);
	});

	test("marks only the tab of the section on screen", () => {
		expect(current(bar("c"))).toEqual(["secbar-c"]);
	});

	test("marks More, wearing that tab's name, when the section on screen is behind it", () => {
		const html = bar("f");
		expect(current(html)).toEqual(["secbar-more"]);
		const more = moreSlot(html);
		expect(more?.text).toBe("icon-fF");
		// The DropDrawer trigger: "menu" on a wide first paint, "dialog" once
		// it is the phone's drawer. Either way it says it opens something.
		expect(attr(more?.tag ?? "", "aria-haspopup")).not.toBeNull();
	});

	test("shows More by its own name while a slotted section is on screen", () => {
		const more = moreSlot(bar("a"));
		expect(more?.text).toBe("More");
		expect(attr(more?.tag ?? "", "aria-expanded")).toBe("false");
	});

	test("keeps the sheet shut until More is tapped", () => {
		const html = bar("a");
		expect(html).not.toContain('role="menu"');
		expect(html).not.toContain("secbar-more-");
	});

	test("renders nothing without tabs", () => {
		expect(
			renderToStaticMarkup(
				<SectionTabBar
					activeId={null}
					label="Sections"
					onSelect={() => undefined}
					tabs={[]}
				/>
			)
		).toBe("");
	});
});

// The sheet itself is the shared bottom drawer, drawn in a portal only once
// it is open in a browser; its rows come from sheetRows.
describe("the More sheet's rows", () => {
	const rows = sheetRows(tabs("e", "f", "g"), "f");

	test("holds every tab behind More by its full name", () => {
		expect(rows.map(({ tab }) => tab.id)).toEqual(["e", "f", "g"]);
		expect(rows.map(({ title }) => title)).toEqual([
			"e in full",
			"f in full",
			"g in full",
		]);
	});

	test("falls back to the short name without a full one", () => {
		const [row] = sheetRows([{ icon: null, id: "x", label: "X" }], null);
		expect(row?.title).toBe("X");
	});

	test("marks the section on screen", () => {
		expect(rows.map((row) => row.current)).toEqual([false, true, false]);
	});
});
