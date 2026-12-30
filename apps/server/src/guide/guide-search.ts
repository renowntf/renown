import type { GuideSection } from "./guide-pages";

// Finds the part of the player guide that fits a question, for the support
// chat. A search on this server and nothing else: no language model, no
// outside service, no cost, and every word of an answer is the guide's own.
// It would rather find nothing than quote a page that does not fit: then a
// person answers.

export interface GuideAnswer {
	/** Lines of the guide, as they stand there. */
	lines: string[];
	section: GuideSection;
}

const STOP = new Set(
	"a about after all also am an and any anyone are as at be been best between but by can could did difference different do does doing done for from get gets getting go goes got had happen happens has have having hello help hey hi how i if in into is it its just know like little long many may me mean means merc mercs much my need not now of off often on one or our out play player players please renown server servers should show so some still tell than thank thanks that the their them then there these they thing this those to too up us use using want was way we were what when where which who why will with work works would you your".split(
		" "
	)
);

/** Other words players use for a word of the guide. */
const SAME: Readonly<Record<string, string>> = {
	achievement: "coin",
	bday: "birthday",
	currency: "bar",
	experience: "xp",
	friend: "party",
	hat: "cosmetic",
	leaderboard: "board",
	lvl: "level",
	matchmaking: "queue",
	medal: "badge",
	money: "bar",
	publish: "share",
	quest: "contract",
	skin: "cosmetic",
	squad: "party",
	submit: "share",
	team: "party",
};

/** A word cut to its stem: "contracts" and "contract" are one word. */
function stem(word: string): string {
	if (word.length < 4 || /\d/.test(word)) {
		return word;
	}
	return word
		.replace(/ies$/, "y")
		.replace(/(ss|sh|ch|x)es$/, "$1")
		.replace(/([^s])s$/, "$1")
		.replace(/(?<=\w{3})(?:ing|ed)$/, "")
		.replace(/(\w)\1$/, "$1")
		.replace(/(?<=\w{4})e$/, "");
}

const wordsOf = (text: string): string[] =>
	text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];

/** Chat commands stay whole: "!settings" is not the word "settings". */
const commandsOf = (text: string): string[] =>
	text.toLowerCase().match(/![a-z]\w+/g) ?? [];

const stemsOf = (text: string): string[] => [
	...wordsOf(text).map(stem),
	...commandsOf(text),
];

const SAME_STEMS = new Map(
	Object.entries(SAME).map(([from, to]) => [stem(from), stem(to)])
);

/** The words a question is about, each once. */
export function termsOf(question: string): string[] {
	const commands = commandsOf(question);
	const rest = commands.reduce(
		(text, command) => text.replace(command, " "),
		question.toLowerCase()
	);
	const words = wordsOf(rest).filter(
		(word) => !STOP.has(word) && (word.length > 1 || /\d/.test(word))
	);
	return [...new Set([...commands, ...words.map(stem)])];
}

const nameOf = (terms: readonly string[]): string => [...terms].sort().join(" ");

interface Entry {
	counts: Map<string, number>;
	length: number;
	/** The words of the section's own heading, or of the page above it. */
	name: string;
	section: GuideSection;
	/** The words of the page's title and the section's heading. */
	title: Set<string>;
}

const K1 = 1.2;
const B = 0.6;
/** A word in the heading counts as this many in the text. */
const TITLE_WEIGHT = 4;
/** The share of a question's meaning a section must hold to be an answer. */
const MIN_COVER = 0.7;
/** And this much meaning in all, unless the headings name all of it. */
const MIN_WEIGHT = 2.2;
/** The lead of a section or a page that is named just as the question asks. */
const NAMED = 2;
/** A command is explained in its own row, before any mention elsewhere. */
const COMMAND = 10;
/** Questions that a number answers. */
const COUNTED = /\bhow (?:many|much|long|often|big)\b|\bwhen\b/i;
const MAX_LINES = 3;
const MAX_CHARS = 700;

/** The row of the command table that explains the command asked about. */
function isRowOf(line: string, terms: readonly string[]): boolean {
	const [command = ""] = terms;
	const names = /^(!\w+[^:.]{0,40}):/.exec(line.toLowerCase())?.[1] ?? "";
	return command.startsWith("!") && names.split(/[\s,]+/).includes(command);
}

export class GuideSearch {
	private readonly entries: Entry[];
	private readonly average: number;
	private readonly holders = new Map<string, number>();

	constructor(sections: readonly GuideSection[]) {
		this.entries = sections.map((whole) => {
			// "The pool:" alone says nothing without the list below it.
			const lines = whole.lines.filter((line) => !line.endsWith(":"));
			const section = { ...whole, lines };
			const counts = new Map<string, number>();
			const words = stemsOf(section.lines.join(" "));
			for (const word of words) {
				counts.set(word, (counts.get(word) ?? 0) + 1);
			}
			const title = new Set(
				stemsOf(`${section.page} ${section.heading ?? ""}`)
			);
			for (const word of new Set([...counts.keys(), ...title])) {
				this.holders.set(word, (this.holders.get(word) ?? 0) + 1);
			}
			return {
				counts,
				length: words.length,
				name: nameOf(termsOf(section.heading ?? section.page)),
				section,
				title,
			};
		});
		this.average =
			this.entries.reduce((sum, entry) => sum + entry.length, 0) /
			Math.max(1, this.entries.length);
	}

	/** How much a word says: a rare one much, one of every page little. */
	private weight(term: string): number {
		const holders = this.holders.get(term) ?? 0;
		return Math.log(1 + (this.entries.length - holders + 0.5) / (holders + 0.5));
	}

	/** The word as the guide has it: itself, or the guide's own word for it. */
	private known(term: string): string {
		const same = SAME_STEMS.get(term);
		return same && !this.holders.has(term) ? same : term;
	}

	/** The part of the guide that answers the question, or null. */
	find(question: string): GuideAnswer | null {
		const terms = [...new Set(termsOf(question).map((term) => this.known(term)))];
		const total = terms.reduce((sum, term) => sum + this.weight(term), 0);
		const asked = nameOf(terms);
		let best: { entry: Entry; score: number } | null = null;
		for (const entry of this.entries) {
			let score = 0;
			let covered = 0;
			let titled = 0;
			for (const term of terms) {
				const count =
					(entry.counts.get(term) ?? 0) +
					(entry.title.has(term) ? TITLE_WEIGHT : 0);
				if (count > 0) {
					const weight = this.weight(term);
					const size = 1 - B + (B * entry.length) / this.average;
					covered += weight;
					titled += entry.title.has(term) ? weight : 0;
					score += (weight * count * (K1 + 1)) / (count + K1 * size);
				}
			}
			// One word alone fits too many pages: a heading or a command must say it.
			const enough =
				terms.every((term) => entry.title.has(term)) ||
				terms[0]?.startsWith("!") ||
				(terms.length > 1 && covered >= MIN_WEIGHT);
			score *= 1 + titled / Math.max(1, total);
			score *= entry.name === asked ? NAMED : 1;
			if (entry.section.lines.some((line) => isRowOf(line, terms))) {
				score *= COMMAND;
			}
			if (
				enough &&
				covered >= total * MIN_COVER &&
				score > (best?.score ?? 0)
			) {
				best = { entry, score };
			}
		}
		if (!best) {
			return null;
		}
		const { section } = best.entry;
		return {
			lines: this.quote(section, terms, COUNTED.test(question)),
			section,
		};
	}

	/** The lines of a section that say most about the question, in order. */
	private quote(
		section: GuideSection,
		terms: readonly string[],
		counted: boolean
	): string[] {
		const ranked = section.lines
			.map((line, at) => {
				const words = new Set(stemsOf(line));
				const score = terms.reduce(
					(sum, term) => sum + (words.has(term) ? this.weight(term) : 0),
					(counted && /\d/.test(line) ? 1 : 0) + (isRowOf(line, terms) ? 5 : 0)
				);
				return { at, line, score };
			})
			.sort((a, b) => b.score - a.score || a.at - b.at);
		const kept: typeof ranked = [];
		let size = 0;
		for (const entry of ranked) {
			const fits = size + entry.line.length <= MAX_CHARS;
			if (kept.length > 0 && !(fits && kept.length < MAX_LINES)) {
				continue;
			}
			// The first line says what the rest is about; a later one must fit.
			const isLead = entry.at === 0 && !terms[0]?.startsWith("!");
			if (kept.length > 0 && entry.score === 0 && !isLead) {
				continue;
			}
			kept.push(entry);
			size += entry.line.length;
		}
		return kept.sort((a, b) => a.at - b.at).map((entry) => entry.line);
	}
}
