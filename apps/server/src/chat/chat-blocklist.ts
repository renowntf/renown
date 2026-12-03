// The global chat's blocklist: slurs that are replaced with asterisks
// (chat-text.ts). One data file, kept short on purpose: it catches the worst
// words, and the Report button and mutes handle the rest.
//
// `prefix: true` also catches longer words that start with it ("...s",
// "...ed"); the short ones match the whole word or its plural only, so
// ordinary words that contain them are left alone.

export interface BlockedWord {
	prefix: boolean;
	word: string;
}

export const CHAT_BLOCKLIST: readonly BlockedWord[] = [
	{ prefix: true, word: "nigger" },
	{ prefix: true, word: "nigga" },
	{ prefix: true, word: "faggot" },
	{ prefix: false, word: "fag" },
	{ prefix: true, word: "retard" },
	{ prefix: true, word: "tranny" },
	{ prefix: true, word: "trannie" },
	{ prefix: false, word: "kike" },
	{ prefix: false, word: "spic" },
	{ prefix: false, word: "chink" },
	{ prefix: false, word: "coon" },
	{ prefix: false, word: "gook" },
	{ prefix: false, word: "dyke" },
	{ prefix: false, word: "paki" },
	{ prefix: true, word: "wetback" },
	{ prefix: true, word: "beaner" },
	{ prefix: true, word: "raghead" },
	{ prefix: true, word: "towelhead" },
	{ prefix: true, word: "sandnigger" },
];
