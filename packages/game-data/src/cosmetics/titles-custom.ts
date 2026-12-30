// The custom title (#282): bought once with Australium bars, then the merc
// writes the words on it, as often as they like. The words are kept with
// their wallet, not in the catalog, and are shown wherever a title is: the
// card, chat, and over the merc's head in game. What the words may look like
// is here, so the form and the API say the same; which words are refused is
// the API's (apps/server/src/custom-title.ts).

import { bars } from "./builders";
import type { CosmeticItem } from "./types";

export const CUSTOM_TITLE_ID = "title-custom";
export const CUSTOM_TITLE_MIN = 2;
/** As long as the longest catalog title; the plugin keeps 47 bytes. */
export const CUSTOM_TITLE_MAX = 24;
/** What a preview shows before the merc has written anything. */
export const CUSTOM_TITLE_PLACEHOLDER = "Your Words Here";

export const customTitle: CosmeticItem = {
	blurb: `Your own words, up to ${CUSTOM_TITLE_MAX} letters. Change them any time.`,
	id: CUSTOM_TITLE_ID,
	kind: "title",
	name: "Custom Title",
	quality: "unique",
	source: bars(27),
};

/** What TF2's text over a head can draw and nothing that formats a line. */
const ALLOWED = /^[A-Za-z0-9 '!?&\-.,+#]*$/;
const LETTER = /[A-Za-z]/;
const LINK = /[A-Za-z0-9]\.[A-Za-z0-9]/;

/** The words as they are kept: no space around them, one between them. */
export function cleanCustomTitle(raw: string): string {
	return raw.trim().replace(/\s+/g, " ");
}

/** Why these words cannot be a title, or null when their shape is fine. */
export function customTitleProblem(text: string): string | null {
	if (text.length < CUSTOM_TITLE_MIN) {
		return `Write at least ${CUSTOM_TITLE_MIN} letters`;
	}
	if (text.length > CUSTOM_TITLE_MAX) {
		return `Keep it to ${CUSTOM_TITLE_MAX} letters`;
	}
	if (!ALLOWED.test(text)) {
		return "Use plain letters, numbers and ' ! ? & - . , + #";
	}
	if (!LETTER.test(text)) {
		return "Use at least one letter";
	}
	return LINK.test(text) ? "Leave links out of your title" : null;
}
