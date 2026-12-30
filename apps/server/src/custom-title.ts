import {
	COSMETIC_CATALOG,
	CUSTOM_TITLE_ID,
	customTitleProblem,
} from "@renown/game-data";

import { isBlockedWord, lettersOf } from "./chat/chat-text";

// Which words a merc may not put on their custom title (#282, game-data
// titles-custom.ts). Every other player sees a title over the merc's head,
// so it is held to more than a chat line: the chat's blocklist, a few more
// rude words, and words that would pass the merc off as staff. Refused, never
// shown with asterisks. Read again each time a title is shown, so a word put
// on a list here also takes it off the mercs who wear it already.

const RUDE = "Mann Co. will not print that. Pick other words.";
const STAFF = "That reads like Renown staff. Pick other words.";
const TAKEN = "That title is in the Catalog. Earn it or buy it there.";

/** A word that starts with one of these is refused ("...ed", "...s"). */
const RUDE_STARTS = [
	"cunt",
	"fuck",
	"hitler",
	"motherfuck",
	"nazi",
	"porn",
	"rapist",
	"slut",
	"whore",
];

/** These only as the whole word: "Shiitake" and "Grape" are fine. */
const RUDE_WORDS = [
	"bullshit",
	"kkk",
	"kys",
	"pedo",
	"pedos",
	"rape",
	"raped",
	"rapes",
	"raping",
	"shit",
	"shithead",
	"shits",
	"shitty",
];

/** The worst ones are also found across the spaces ("fu ck"). */
const RUDE_ANYWHERE = ["faggot", "fuck", "hitler", "nigga", "nigger"];

const STAFF_WORDS: ReadonlySet<string> = new Set([
	"console",
	"dev",
	"developer",
	"developers",
	"devs",
	"mod",
	"mods",
	"official",
	"owner",
	"staff",
	"valve",
]);
/** "Admin" in any longer word, but not in "Badminton". */
const STAFF_PART = /(?<!b)admin|moderator/;

/** Every letter may repeat ("fuuuck"), none may be left out. */
const repeating = (word: string) =>
	Array.from(word, (letter) => `${letter}+`).join("");

const RUDE_TOKENS = [
	...RUDE_STARTS.map((word) => new RegExp(`^${repeating(word)}`)),
	...RUDE_WORDS.map((word) => new RegExp(`^${repeating(word)}$`)),
];
const RUDE_TEXT = RUDE_ANYWHERE.map((word) => new RegExp(repeating(word)));

const MARKS = /[^A-Za-z0-9]+/;

/**
 * The words as the lists read them: split at spaces ("sh!t"), split at every
 * mark ("Big-Admin"), and letters standing alone put together ("A d m i n").
 */
function wordsOf(text: string): string[] {
	const parts = text.split(MARKS);
	const spelled = parts
		.map((part) => (part.length === 1 ? part : " "))
		.join("")
		.split(" ");
	return [...text.split(" "), ...parts, ...spelled].filter(Boolean);
}

/** Why a merc may not wear these words, or null. */
export function customTitleRefusal(text: string): string | null {
	const words = wordsOf(text);
	const all = lettersOf(text);
	if (
		RUDE_TEXT.some((pattern) => pattern.test(all)) ||
		words.some(
			(word) =>
				isBlockedWord(word) ||
				RUDE_TOKENS.some((pattern) => pattern.test(lettersOf(word)))
		)
	) {
		return RUDE;
	}
	const staff = words.map(lettersOf);
	return staff.some((word) => STAFF_WORDS.has(word) || STAFF_PART.test(word))
		? STAFF
		: null;
}

/** A name without its marks, so "Tank Buster!" is still Tank Buster. */
const nameKey = (name: string) => lettersOf(name.split(MARKS).join(""));

const CATALOG_TITLES: ReadonlySet<string> = new Set(
	COSMETIC_CATALOG.filter(
		(item) => item.kind === "title" && item.id !== CUSTOM_TITLE_ID
	).map((item) => nameKey(item.name))
);

/** Why these words cannot be saved, or null. Another title's name is refused
 * here only: a title added later takes nobody's words away. */
export function customTitleSaveProblem(text: string): string | null {
	return (
		customTitleProblem(text) ??
		customTitleRefusal(text) ??
		(CATALOG_TITLES.has(nameKey(text)) ? TAKEN : null)
	);
}

/** The kept words when they may still be shown, or null. */
export function shownCustomTitle(kept: unknown): string | null {
	return typeof kept === "string" &&
		customTitleProblem(kept) === null &&
		customTitleRefusal(kept) === null
		? kept
		: null;
}
