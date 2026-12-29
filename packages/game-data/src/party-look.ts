// Where a party member's merc looks in the squad lineup: in the lobby and on
// the end screen your merc's head follows your pointer, and your party sees
// it. A lineup on screen says so with a slow beat (POST
// /api/renown/party/look); only while another member's beat was heard does it
// send its moves too, a few times a second. The API keeps none of it: it
// passes each look on to the party's own topic `party:<partyId>` (events.ts).

import { isRecord } from "./lib/numbers";

/** The event a member's look arrives as, on `party:<partyId>`. */
export const PARTY_LOOK_EVENT = "party.look";

/** The furthest a merc looks to the side, and up or down, in degrees. */
export const PARTY_LOOK_YAW = 60;
export const PARTY_LOOK_PITCH = 30;

/** A lineup on screen says it is there this often. */
export const PARTY_LOOK_BEAT_MS = 5000;
/** A member not heard for this long is no longer watching. */
export const PARTY_LOOK_HEARD_MS = 12_000;
/** The least time between two looks a lineup sends. */
export const PARTY_LOOK_GAP_MS = 250;

/** A direction in whole degrees: 0, 0 looks out of the screen, yaw grows to
 * the screen's right and pitch upwards. */
export interface LookAim {
	pitch: number;
	yaw: number;
}

export interface PartyLookEvent {
	/** Null while the merc looks at nothing: the head is the pose's own. */
	look: LookAim | null;
	steamId: string;
}

function within(value: unknown, limit: number): value is number {
	return Number.isInteger(value) && Math.abs(value as number) <= limit;
}

/** The data of a look event, or null when it is not one. */
export function parsePartyLook(value: unknown): PartyLookEvent | null {
	if (!(isRecord(value) && typeof value.steamId === "string")) {
		return null;
	}
	const { look, steamId } = value;
	if (look === null) {
		return { look: null, steamId };
	}
	return isRecord(look) &&
		within(look.pitch, PARTY_LOOK_PITCH) &&
		within(look.yaw, PARTY_LOOK_YAW)
		? { look: { pitch: look.pitch, yaw: look.yaw }, steamId }
		: null;
}