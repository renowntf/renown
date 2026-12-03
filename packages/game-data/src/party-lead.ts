// Who leads a party, and how the other members have a say without a vote
// (owner, 1 Dec 2026). The leader picks the missions and starts the queue.
// Members suggest missions, and the leader's picker counts them. A leader
// who is away while the party waits hands the lead to a member who is here.
// The API and the site both read these rules.

import { isRecord } from "./lib/numbers";
import type { PartyHandover, PartyHandoverReason, PartyMember } from "./party";

/** Missions one member can suggest at a time. */
export const PARTY_MAX_WANTS = 3;
/**
 * A leader who did nothing on the site for this long, while the party is not
 * in the queue, hands the lead to a member who is here.
 */
export const LEADER_IDLE_MS = 5 * 60_000;
/** The site reports its player idle after this long without input. */
export const INPUT_IDLE_MS = 60_000;
/** A change of leader is shown to the party for this long. */
export const HANDOVER_NOTICE_MS = 2 * 60_000;

export interface MissionSuggestion {
	/** The members who want it, in party order. */
	by: readonly PartyMember[];
	entryId: string;
}

/**
 * The missions the members suggest, most wanted first, then in the order
 * they were first suggested. The leader's own wants do not count: the
 * leader picks.
 */
export function missionSuggestions(
	members: readonly PartyMember[]
): MissionSuggestion[] {
	const byEntry = new Map<string, PartyMember[]>();
	for (const member of members) {
		if (member.leader) {
			continue;
		}
		for (const entryId of new Set(member.wants ?? [])) {
			byEntry.set(entryId, [...(byEntry.get(entryId) ?? []), member]);
		}
	}
	return [...byEntry]
		.map(([entryId, by], index) => ({ by, entryId, index }))
		.sort((a, b) => b.by.length - a.by.length || a.index - b.index)
		.map(({ by, entryId }) => ({ by, entryId }));
}

/** "1 wants", "3 want". */
export function wantCount(count: number): string {
	return `${count} ${count === 1 ? "wants" : "want"}`;
}

/** Whether this member may suggest one more mission. */
export function canWantMore(member: Pick<PartyMember, "wants">): boolean {
	return (member.wants ?? []).length < PARTY_MAX_WANTS;
}

const REASONS: readonly PartyHandoverReason[] = ["away", "left", "promoted"];

function named(value: unknown): PartyHandover["from"] | null {
	if (!isRecord(value) || typeof value.steamId !== "string") {
		return null;
	}
	return {
		displayName:
			typeof value.displayName === "string" && value.displayName
				? value.displayName
				: "Mercenary",
		steamId: value.steamId,
	};
}

/** A handover from the API, or null for anything else. */
export function parseHandover(value: unknown): PartyHandover | null {
	if (!isRecord(value) || typeof value.at !== "string") {
		return null;
	}
	const from = named(value.from);
	const to = named(value.to);
	const reason = REASONS.find((entry) => entry === value.reason);
	return from && to && reason ? { at: value.at, from, reason, to } : null;
}

const IDLE_MINUTES = Math.round(LEADER_IDLE_MS / 60_000);

/** The change of leader as one member reads it. */
export function handoverText(
	handover: PartyHandover,
	viewerSteamId: string
): { body: string; title: string } {
	const from = handover.from.displayName;
	const to = handover.to.displayName;
	const youLead = handover.to.steamId === viewerSteamId;
	const youLed = handover.from.steamId === viewerSteamId;
	const title = youLead ? "You lead the party now" : "New party leader";
	if (handover.reason === "promoted") {
		if (youLead) {
			return { body: `${from} made you the party leader.`, title };
		}
		return {
			body: youLed
				? `You made ${to} the party leader.`
				: `${from} made ${to} the party leader.`,
			title,
		};
	}
	const why =
		handover.reason === "away"
			? `${youLed ? "You were" : `${from} was`} away for ${IDLE_MINUTES} minutes.`
			: `${from} left the party.`;
	return {
		body: youLead
			? `${why} You pick the missions and start the queue now.`
			: `${to} leads the party now. ${why}`,
		title,
	};
}
