import type { SortedResult } from "fumadocs-core/search";

// The order of the docs search. Fumadocs finds the words of a page. It does
// not know that a player who types "speedrun" wants Timed runs, or that the
// API reference is for developers. So: the page a player's own word stands
// for, then a page with the words in its title, then the other pages, and the
// API reference last.

/** Words players type for a page that does not say them, or not first. */
export const SAID_FOR: Readonly<Record<string, readonly string[]>> = {
	"contracts-rotation": ["dailies", "weeklies", "reroll"],
	cosmetics: ["hat", "skin", "unusual"],
	"game-modes": ["10 players", "big squad", "modes"],
	"lobby-and-queue": [
		"abandon",
		"afk",
		"cooldown",
		"crash",
		"invite",
		"join a server",
		"kicked",
		"lag",
		"leave penalty",
		"leaver",
		"matchmaking",
		"ping",
		"reconnect",
		"rejoin",
	],
	"mission-workshop": [
		"custom mission",
		"make a mission",
		"mission editor",
		"popfile",
		"pop file",
	],
	progression: ["currency", "economy", "tour", "tour of duty"],
	stats: ["achievement", "leaderboard", "ranking"],
	support: [
		"appeal",
		"ban",
		"bug",
		"cheater",
		"contact",
		"delete my account",
		"hacker",
		"password",
		"refund",
		"report",
		"ticket",
	],
	"timed-runs": ["fastest", "speedrun", "speedrunning", "world record", "wr"],
};

export interface SearchPage {
	description?: string;
	title: string;
	url: string;
}

const WORD = /[\p{L}\p{N}]+/gu;
const API_URL = /^\/docs\/api(?:\/|$)/;
const API_WORD = /^(?:api|endpoint|openapi|rest)$/;
/** A word still being typed counts from this many letters on. */
const TYPED = 4;

const wordsOf = (text: string): string[] =>
	(text.toLowerCase().match(WORD) ?? []).map((word) =>
		word.length > 3 ? word.replace(/([^s])s$/, "$1") : word
	);

/** True when the typed words hold the phrase, or are its beginning. */
function says(typed: string, phrase: string): boolean {
	const whole = wordsOf(phrase).join(" ");
	return (
		` ${typed} `.includes(` ${whole} `) ||
		(typed.length >= TYPED && whole.startsWith(typed))
	);
}

const isApiWord = (word: string): boolean => API_WORD.test(word);

/** The pages the words stand for, by their slug. */
export function pagesSaid(query: string): string[] {
	const typed = wordsOf(query).join(" ");
	return Object.entries(SAID_FOR)
		.filter(([, phrases]) => phrases.some((phrase) => says(typed, phrase)))
		.map(([slug]) => slug);
}

/** The hits of each page together, as the search dialog lists them. */
function groupsOf(hits: readonly SortedResult[]): SortedResult[][] {
	const groups: SortedResult[][] = [];
	for (const hit of hits) {
		const last = groups.at(-1);
		if (hit.type === "page" || !last) {
			groups.push([hit]);
		} else {
			last.push(hit);
		}
	}
	return groups;
}

/** A page that had no hit: its title, and what it is about. */
function pageHits({ description, title, url }: SearchPage): SortedResult[] {
	const hits: SortedResult[] = [
		{ content: title, id: url, type: "page", url },
	];
	if (description) {
		hits.push({ content: description, id: `${url}-said`, type: "text", url });
	}
	return hits;
}

/** Fumadocs' hits in the order above, with the pages the words stand for. */
export function orderHits(
	query: string,
	hits: readonly SortedResult[],
	pageOf: (slug: string) => SearchPage | undefined
): SortedResult[] {
	const typed = wordsOf(query);
	const groups = groupsOf(hits);
	const said = pagesSaid(query).flatMap((slug) => pageOf(slug) ?? []);
	const first = said.map(
		(page) => groups.find(([head]) => head?.url === page.url) ?? pageHits(page)
	);
	const rank = ([head]: SortedResult[]): number => {
		if (!head || (API_URL.test(head.url) && !typed.some(isApiWord))) {
			return 2;
		}
		const title = wordsOf(head.content.replace(/<\/?mark>/g, ""));
		return typed.length > 0 &&
			typed.every((word) => title.some((own) => own.startsWith(word)))
			? 0
			: 1;
	};
	const rest = groups
		.filter((group) => !first.includes(group))
		.sort((one, other) => rank(one) - rank(other));
	return [...first, ...rest].flat();
}
