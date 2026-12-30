import { describe, expect, test } from "bun:test";

import { loadStylesFirst, type StyleWindow } from "./late-styles";

interface Link {
	after: (link: Link) => void;
	dataset: { precedence?: string };
	getAttribute: () => string;
	href: string;
	onerror?: () => void;
	onload?: () => void;
	remove: () => void;
	setAttribute: (name: string, value: string) => void;
}

/** A page with the sheets named, and what Next handed to React. */
function page(...hrefs: string[]) {
	const links: Link[] = [];
	const handed: string[] = [];
	const make = (href = ""): Link => {
		const link: Link = {
			after: (next) => links.splice(links.indexOf(link) + 1, 0, next),
			dataset: {},
			getAttribute: () => link.href,
			href,
			remove: () => links.splice(links.indexOf(link), 1),
			setAttribute: (_name, value) => {
				link.href = value;
			},
		};
		return link;
	};
	links.push(...hrefs.map((href) => make(href)));
	const win = {
		_N_E_STYLE_LOAD: (href: string) => {
			handed.push(href);
			return Promise.resolve();
		},
		document: {
			createElement: () => make(),
			head: { append: (link: Link) => links.push(link) },
			querySelectorAll: () => links,
		},
	};
	loadStylesFirst(win as unknown as StyleWindow);
	return { handed, links, load: win._N_E_STYLE_LOAD };
}

describe("a late stylesheet", () => {
	test("is in the page before React hears of it", async () => {
		const { handed, links, load } = page("/a.css", "/b.css");
		const loaded = load("/late.css");
		expect(links.map(({ href }) => href)).toEqual([
			"/a.css",
			"/b.css",
			"/late.css",
		]);
		expect(links[2]?.dataset.precedence).toBe("next");
		expect(handed).toEqual([]);
		links[2]?.onload?.();
		await loaded;
		expect(handed).toEqual(["/late.css"]);
	});

	test("goes in once", async () => {
		const { handed, links, load } = page("/a.css");
		await load("/a.css");
		expect(links).toHaveLength(1);
		expect(handed).toEqual(["/a.css"]);
	});

	test("that fails is left to Next", async () => {
		const { handed, links, load } = page();
		const loaded = load("/late.css");
		links[0]?.onerror?.();
		await loaded;
		expect(links).toHaveLength(0);
		expect(handed).toEqual(["/late.css"]);
	});

	test("without Next's own function nothing is put in", () => {
		const win = { document: {} } as StyleWindow;
		loadStylesFirst(win);
		expect(win._N_E_STYLE_LOAD).toBeUndefined();
	});
});
