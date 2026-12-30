// A party member's taunt: when a merc taunts in the lobby or on the end
// screen, the party sees it (POST /api/renown/party/taunt). The API keeps
// none of it: it passes each taunt on to the party's own topic
// `party:<partyId>` (events.ts). A partner taunt can be joined for a short
// while: `with` is the member who started it, and both start it together.

import { isTauntId } from "./cosmetics/taunts";
import { isRecord } from "./lib/numbers";

/** The event a member's taunt arrives as, on `party:<partyId>`. */
export const PARTY_TAUNT_EVENT = "party.taunt";

/** A partner taunt can be joined for this long after it started. */
export const PARTY_TAUNT_JOIN_MS = 10_000;

export interface PartyTauntEvent {
	steamId: string;
	/** The taunt's id in the lobby's list: "conga", or "weapon". */
	tauntId: string;
	/** The member whose partner taunt this one joins. */
	with?: string;
}

/** The data of a taunt event, or null when it is not one. */
export function parsePartyTaunt(value: unknown): PartyTauntEvent | null {
	if (
		!(
			isRecord(value) &&
			typeof value.steamId === "string" &&
			isTauntId(value.tauntId)
		)
	) {
		return null;
	}
	const { steamId, tauntId } = value;
	if (value.with === undefined) {
		return { steamId, tauntId };
	}
	return typeof value.with === "string" && value.with !== steamId
		? { steamId, tauntId, with: value.with }
		: null;
}
