import { chatTextProblem, cleanChatText } from "@renown/game-data";

import { type BlockedWord, CHAT_BLOCKLIST } from "./chat-blocklist";

// A line's text as it is stored: cleaned (game-data chat.ts) and with the
// blocklist's words replaced by asterisks of the same length.

const LEET: Readonly<Record<string, string>> = {
	$: "s",
	"0": "o",
	"1": "i",
	"3": "e",
	"4": "a",
	"5": "s",
	"7": "t",
	"@": "a",
	"!": "i",
	"|": "i",
};

const WORD = /[\p{L}\p{N}@$!|]+/gu;

/** A word as the blocklists read it: lower case, look-alikes as letters. */
export function lettersOf(word: string): string {
	return Array.from(word.normalize("NFKD").toLowerCase())
		.map((char) => LEET[char] ?? char)
		.join("")
		.replace(/[^a-z]/g, "");
}

/**
 * Each blocked word as a pattern where every letter may repeat ("niiigger"),
 * but no letter may be left out, so "niger" or "con" never match.
 */
function patternOf(entry: BlockedWord): RegExp {
	const letters = Array.from(lettersOf(entry.word))
		.map((char) => `${char}+`)
		.join("");
	return new RegExp(entry.prefix ? `^${letters}` : `^${letters}s?$`);
}

const BLOCKED = CHAT_BLOCKLIST.map(patternOf);

export function isBlockedWord(word: string): boolean {
	const plain = lettersOf(word);
	return BLOCKED.some((pattern) => pattern.test(plain));
}

/** Replaces every blocked word with asterisks. */
export function maskBlockedWords(text: string): string {
	return text.replace(WORD, (word) =>
		isBlockedWord(word) ? "*".repeat(Array.from(word).length) : word
	);
}

/** The text to store, or why it cannot be posted. */
export function prepareChatText(
	raw: string
): { text: string } | { problem: string } {
	const cleaned = cleanChatText(raw);
	const problem = chatTextProblem(cleaned);
	return problem ? { problem } : { text: maskBlockedWords(cleaned) };
}
