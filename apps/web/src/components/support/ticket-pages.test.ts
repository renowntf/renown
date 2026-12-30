import { describe, expect, test } from "bun:test";

import { ticketPager, withPage } from "./ticket-pages";

// The pages of a ticket list: "Show more" reads the next one and nothing
// again, and a live change keeps every open page. Example numbers only.

const page = (numbers: number[], next: string | null) => ({
	next,
	tickets: numbers.map((number) => ({ number })),
});
type Page = ReturnType<typeof page>;

const PAGES: Record<string, Page> = {
	"": page([9, 8], "a"),
	a: page([7, 6], "b"),
	b: page([5], null),
};
const { signal } = new AbortController();

/** A pager over PAGES, with every address it read. */
function example() {
	const asked: (string | null)[] = [];
	const pager = ticketPager<Page>((before) => {
		asked.push(before);
		const data = PAGES[before ?? ""] ?? page([], null);
		return Promise.resolve({ data, ok: true });
	});
	const read = async () => {
		const answer = await pager.read(signal);
		return answer.ok ? answer.data.tickets.map(({ number }) => number) : null;
	};
	return { asked, pager, read };
}

describe("The pages of a ticket list", () => {
	test("Show more reads the next page only, until there is none", async () => {
		const { asked, pager, read } = example();
		expect(await read()).toEqual([9, 8]);
		pager.more();
		expect(await read()).toEqual([9, 8, 7, 6]);
		pager.more();
		expect(await read()).toEqual([9, 8, 7, 6, 5]);
		expect(asked).toEqual([null, "a", "b"]);
	});

	test("a change reads every open page again", async () => {
		const { asked, pager, read } = example();
		await read();
		pager.more();
		await read();
		asked.length = 0;
		expect(await read()).toEqual([9, 8, 7, 6]);
		expect(asked).toEqual([null, "a"]);
	});

	test("pressed while a change is read, the read after has the page", async () => {
		const { pager, read } = example();
		await read();
		const running = read();
		pager.more();
		await running;
		expect(await read()).toEqual([9, 8, 7, 6]);
	});

	test("a page that did not load can be asked for again", async () => {
		let isDown = false;
		const pager = ticketPager<Page>((before) =>
			Promise.resolve(
				isDown
					? { error: "Not available", ok: false, status: 503 }
					: { data: PAGES[before ?? ""] ?? page([], null), ok: true }
			)
		);
		await pager.read(signal);
		isDown = true;
		pager.more();
		expect((await pager.read(signal)).ok).toBe(false);
		isDown = false;
		pager.more();
		const answer = await pager.read(signal);
		expect(answer.ok && answer.data.tickets).toHaveLength(4);
	});

	test("a ticket that moved between two reads is there once", () => {
		const both = withPage(page([9, 8], "a"), page([8, 7], null));
		expect(both).toEqual(page([9, 8, 7], null));
	});
});
