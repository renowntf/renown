import type { TicketGuideLink } from "@renown/game-data";

import { traceIdsIn } from "../tickets/ticket-model";
import { guide } from "./guide";
import { type GuideSearch, termsOf } from "./guide-search";

// What the guide says to a message of the support chat, before a person does.
// It answers how Renown works, in the guide's own words and with the page
// they stand on. What is about the player's own account, a fault, another
// player, or simply not in the guide goes to staff.

export interface GuideReply {
	guide: TicketGuideLink[];
	/** The guide goes on with the next message; false hands over to staff. */
	stays: boolean;
	text: string;
}

const GREETING =
	"I am a search of the Renown guide, not a person. Ask how something works and I look it up, or choose Talk to a person.";
const TO_STAFF =
	"I am a search of the Renown guide, not a person, and this one is for staff. They have your message now and answer when they are around.";

/** A question is short; a long message tells what happened. */
const QUESTION_MAX = 300;

/** Only a person can help with these, however they are asked. */
const FOR_PEOPLE =
	/\b(?:bann?(?:ed|s)?|unban|refund\w*|scam\w*|hack(?:ed|er|ers|ing|s)?|cheat(?:er|ers|ing)|harass\w*|toxic|staff|admins?|mods?|moderators?|human|person|(?:delete|lost|recover) my account|hired?|hiring)\b/i;
/** Something went wrong, unless it is asked how it works. */
const WENT_WRONG =
	/\b(?:did ?n['o]?t|does ?n['o]?t|is ?n['o]?t|was ?n['o]?t|can ?n?['o]?t|cannot|won'?t|not working|never got|lost|missing|gone|disappeared|broken?|bug(?:ged|gy|s)?|crash(?:ed|es|ing)?|stuck|frozen|froze|error|wrong|glitch\w*|kicked|disconnect\w*)\b/i;
const ASKS = /^\W*(?:how|what|when|where|which|who|is there|are there)\b/i;

/** Whether a message is for staff and not for the guide. */
export function isForStaff(text: string): boolean {
	const ids = traceIdsIn(text);
	return (
		text.length > QUESTION_MAX ||
		Boolean(ids.errorId ?? ids.matchId ?? ids.reportId) ||
		FOR_PEOPLE.test(text) ||
		(WENT_WRONG.test(text) && !ASKS.test(text))
	);
}

export function guideReply(
	text: string,
	search: GuideSearch = guide()
): GuideReply {
	if (isForStaff(text)) {
		return { guide: [], stays: false, text: TO_STAFF };
	}
	if (termsOf(text).length === 0) {
		return { guide: [], stays: true, text: GREETING };
	}
	const found = search.find(text);
	if (!found) {
		return { guide: [], stays: false, text: TO_STAFF };
	}
	const { heading, page, path } = found.section;
	return {
		guide: [{ path, title: heading ? `${page}: ${heading}` : page }],
		stays: true,
		text: found.lines.join("\n\n"),
	};
}
