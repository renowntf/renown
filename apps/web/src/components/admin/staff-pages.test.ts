import { describe, expect, test } from "bun:test";

import { pagePath, readStaffPages, type StaffPage } from "./staff-pages";

// The pages of a long staff list. Example ids only.

const page = (ids: string[], next: string | null): StaffPage => ({
	items: ids.map((id) => ({ id })),
	next,
});

const PAGES: Record<string, StaffPage> = {
	"": page(["a", "b"], "1-b"),
	"1-b": page(["b", "c"], "2-c"),
	"2-c": page(["d"], null),
};

/** Reads that many pages of PAGES, and tells what was asked. */
async function open(pages: number, down?: string) {
	const asked: (string | null)[] = [];
	const answer = await readStaffPages((after) => {
		asked.push(after);
		const data = PAGES[after ?? ""];
		return Promise.resolve(
			data && after !== down ? { data } : { error: "Example" }
		);
	}, pages);
	return { answer, asked };
}

describe("The pages of a staff list", () => {
	test("open one after the other to the end, each row once", async () => {
		expect((await open(1)).answer).toEqual({ data: page(["a", "b"], "1-b") });
		expect((await open(2)).answer).toEqual({
			data: page(["a", "b", "c"], "2-c"),
		});
		const all = await open(9);
		expect(all.answer).toEqual({ data: page(["a", "b", "c", "d"], null) });
		expect(all.asked).toEqual([null, "1-b", "2-c"]);
	});

	test("a page that does not load fails the read, never a short list", async () => {
		expect((await open(3, "2-c")).answer).toEqual({ error: "Example" });
	});

	test("the address asks for the page behind a row", () => {
		expect(pagePath("/list", null)).toBe("/list");
		expect(pagePath("/list", "1-o_1:7")).toBe("/list?after=1-o_1%3A7");
		expect(pagePath("/list?show=answered", "1-b")).toBe(
			"/list?show=answered&after=1-b"
		);
	});
});
