// The party chat: a chat room only the mercs of one party see, next to the
// global chat (chat.ts). Its lines have the same shape and the same rules as
// global lines (length, rate, mutes, the word filter); they are kept by party
// and pushed on the party's own topic `party:<partyId>` (events.ts), which
// only its members may follow. A merc reads the lines written since they
// joined the party, so a new member never sees what was said before them.

import type { ChatLine } from "./chat";
import { parseChatLine } from "./chat-parse";
import { isRecord } from "./lib/numbers";

/** The event a new party line arrives as, on `party:<partyId>`. */
export const PARTY_CHAT_EVENTS = {
	line: "party.chat.line",
} as const;

/** GET /api/renown/chat/party: the party's newest lines, oldest first. */
export interface PartyChatAnswer {
	hasOlder: boolean;
	lines: ChatLine[];
	/** The party the lines are from; null for a merc in no party. */
	partyId: string | null;
}

/** Reads a party chat answer; anything malformed is dropped. */
export function parsePartyChatAnswer(value: unknown): PartyChatAnswer | null {
	if (!(isRecord(value) && Array.isArray(value.lines))) {
		return null;
	}
	return {
		hasOlder: value.hasOlder === true,
		lines: value.lines.flatMap((line) => parseChatLine(line) ?? []),
		partyId: typeof value.partyId === "string" ? value.partyId : null,
	};
}
