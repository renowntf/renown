import { TRADE_CHAT_MAX, TRADE_MESSAGE_MAX } from "@renown/game-data";
import type { Db } from "mongodb";

import { muteRefusal } from "../chat/chat-post";
import { prepareChatText } from "../chat/chat-text";
import { refusal, type TradeRefusal } from "./trade-model";

// What mercs write to each other in a trade goes through the same checks as
// live chat: a muted merc writes nothing, and the words are cleaned.

/** Letters that show as nothing. */
const BLANK = /[\u115f\u1160\u2800\u3164\uffa0]/gu;

/** One line of plain text: only what can be seen, read the way it is. */
export function plainLine(text: string, most: number): string {
	const line = text
		.replace(/[\p{Cc}\s]+/gu, " ")
		.replace(/[\p{Cf}\p{Co}\p{Cs}]+/gu, "")
		.replace(BLANK, "")
		.replace(/(\p{M}{2})\p{M}+/gu, "$1")
		.replace(/ +/g, " ")
		.trim();
	return Array.from(line).slice(0, most).join("").trim();
}

async function checked(
	db: Db,
	steamId: string,
	line: string,
	now: Date
): Promise<{ text: string } | TradeRefusal> {
	const muted = await muteRefusal(db, steamId, now);
	if (muted && "refusal" in muted) {
		return refusal(muted.refusal.error, 403);
	}
	const prepared = prepareChatText(line);
	return "problem" in prepared ? refusal(prepared.problem, 400) : prepared;
}

/** The message of an offer. None is fine, also for a muted merc. */
export async function offerWords(
	db: Db,
	steamId: string,
	raw: string,
	now: Date
): Promise<{ text: string } | TradeRefusal> {
	const line = plainLine(raw, TRADE_MESSAGE_MAX);
	return line ? await checked(db, steamId, line, now) : { text: "" };
}

/** A line said at the counter. */
export async function chatWords(
	db: Db,
	steamId: string,
	raw: string,
	now: Date
): Promise<{ text: string } | TradeRefusal> {
	return await checked(db, steamId, plainLine(raw, TRADE_CHAT_MAX), now);
}
