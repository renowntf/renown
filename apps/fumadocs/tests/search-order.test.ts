/// <reference types="bun" />
import { describe, expect, test } from "bun:test";
import type { SortedResult } from "fumadocs-core/search";

import { orderHits, pagesSaid, SAID_FOR } from "../src/lib/search-order";
import { pageSlugs } from "./docs-pages";

const page = (path: string, title: string): SortedResult[] => [
	{ content: title, id: path, type: "page", url: `/docs/${path}` },
	{ content: "a line", id: `${path}-0`, type: "text", url: `/docs/${path}#a` },
];
const pageOf = (slug: string) => ({
	description: `About ${slug}`,
	title: slug,
	url: `/docs/${slug}`,
});
const pagesOf = (hits: readonly SortedResult[]) =>
	hits.filter((hit) => hit.type === "page").map((hit) => hit.url);

describe("the order of the docs search", () => {
	test("every page of the word list is a page", () => {
		expect(
			Object.keys(SAID_FOR).filter((slug) => !pageSlugs.includes(slug))
		).toEqual([]);
	});

	test("a player's own word finds its page, also with no hit", () => {
		const hits = orderHits("speedrun", [], pageOf);
		expect(hits.map((hit) => [hit.type, hit.url, hit.content])).toEqual([
			["page", "/docs/timed-runs", "timed-runs"],
			["text", "/docs/timed-runs", "About timed-runs"],
		]);
		expect(pagesSaid("popfile")).toEqual(["mission-workshop"]);
		expect(pagesSaid("Leave penalty")).toEqual(["lobby-and-queue"]);
		expect(pagesSaid("how do I appeal a ban?")).toEqual(["support"]);
		expect(pagesSaid("leaderboards")).toEqual(["stats"]);
	});

	test("a word counts while it is typed, a short one only when whole", () => {
		expect(pagesSaid("speedr")).toEqual(["timed-runs"]);
		expect(pagesSaid("la")).toEqual([]);
		expect(pagesSaid("lag")).toEqual(["lobby-and-queue"]);
		expect(pagesSaid("banner")).toEqual([]);
		expect(pagesSaid("")).toEqual([]);
	});

	test("the page's own hits move up with it, once", () => {
		const hits = [
			...page("contracts", "Contracts"),
			...page("support", "Support and tickets"),
		];
		const ordered = orderHits("report a cheater", hits, pageOf);
		expect(ordered).toHaveLength(4);
		expect(pagesOf(ordered)).toEqual(["/docs/support", "/docs/contracts"]);
		expect(ordered[1]?.content).toBe("a line");
	});

	test("title, then text, then the API reference", () => {
		const hits = [
			...page("api/party/postPartyLeave", "Leave the season pass"),
			...page("progression", "Progression and economy"),
			...page("season-pass", "<mark>Season</mark> <mark>pass</mark>"),
		];
		expect(pagesOf(orderHits("season pass", hits, pageOf))).toEqual([
			"/docs/season-pass",
			"/docs/progression",
			"/docs/api/party/postPartyLeave",
		]);
	});

	test("who asks for the API gets it as found", () => {
		const hits = [
			...page("api/status/getHealth", "Health of the API"),
			...page("progression", "Progression and economy"),
		];
		expect(pagesOf(orderHits("api health", hits, pageOf))[0]).toBe(
			"/docs/api/status/getHealth"
		);
	});
});
