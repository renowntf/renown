// Ready up in words: who the party waits for before its leader can press
// Find a game, and whether the party is in the queue without you. The API
// decides both (party-ready.ts and services/queue-leave.ts of the server);
// the buttons are in ready-action.tsx and queue-action.tsx.

import type { PartyMember, PartyStatus } from "@renown/game-data";

import { partyMembers } from "../party-view";

/** True for a member the party does not wait for: the leader always is, and
 * so is everyone when an older API has no ready-up. */
export function memberReady(member: PartyMember): boolean {
	return member.leader || member.ready !== false;
}

/** The small line on the leader's button: who still has to ready up. Null
 * when everyone is ready. */
export function waitingLine(members: readonly PartyMember[]): string | null {
	const waiting = members.filter((member) => !memberReady(member));
	const [first, second] = waiting;
	if (!first) {
		return null;
	}
	if (!second) {
		return `Waiting for ${first.displayName} to ready up`;
	}
	return waiting.length === 2
		? `Waiting for ${first.displayName} and ${second.displayName} to ready up`
		: `Waiting for ${waiting.length} mercs to ready up`;
}

/** True when the rest of the party is in the queue and you are not: you left
 * it, or you joined a server from TF2. */
export function queuedWithoutYou(status: PartyStatus): boolean {
	if (status.queue) {
		return false;
	}
	const members = partyMembers(status);
	return (
		members.some((member) => !member.you && member.queued === true) &&
		members.every((member) => !member.you || member.arrivedAt === null)
	);
}

/** True when stopping the queue stops it for other mercs too. */
export function leadsParty(status: PartyStatus): boolean {
	const members = partyMembers(status);
	return (
		members.length > 1 && members.some((member) => member.you && member.leader)
	);
}
