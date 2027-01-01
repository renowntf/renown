// The party as the squad lineup stands it (squad-lineup.tsx): each member
// with what a click on their plate offers (the leader promotes or kicks, you
// leave), each invite still out with its "Withdraw" (for the leader and for
// who sent it), and each empty place as an Invite button. The home lobby
// stands this room (lobby-squad.tsx).

import type { PartyMember, PartyPending, PartyStatus } from "@renown/game-data";

import {
	isPartyLeader,
	type PartySlot,
	partyMembers,
	partySlots,
} from "../party-view";
import { blockingLimits } from "../party-settings-view";
import { partyLineup } from "../squad/lineup-data";
import type {
	LineupAction,
	LineupMerc,
	LineupOpenSlot,
} from "../squad/lineup-types";
import type { PartyState } from "../use-party";

function memberActions(
	member: PartyMember,
	status: PartyStatus,
	party: PartyState
): readonly LineupAction[] {
	const leader = isPartyLeader(status);
	if (member.you) {
		return status.party && status.party.members.length > 1
			? [
					{
						danger: true,
						disabled: party.busy("leave"),
						key: "leave",
						label: "Leave party",
						run: () => void party.leave(),
					},
				]
			: [];
	}
	if (!leader) {
		return [];
	}
	const promote = `promote:${member.steamId}`;
	const kick = `kick:${member.steamId}`;
	return [
		{
			disabled: party.busy(promote),
			key: promote,
			label: "Make party leader",
			run: () => void party.promote(member.steamId),
		},
		{
			danger: true,
			disabled: party.busy(kick),
			key: kick,
			label: "Kick from party",
			run: () => void party.kick(member.steamId),
		},
	];
}

function pendingActions(
	pending: PartyPending,
	status: PartyStatus,
	party: PartyState
): readonly LineupAction[] {
	const key = `kick:${pending.steamId}`;
	return isPartyLeader(status) || pending.yours
		? [
				{
					danger: true,
					disabled: party.busy(key),
					key,
					label: "Withdraw invite",
					run: () => void party.withdraw(pending.steamId),
				},
			]
		: [];
}

export interface PartyRoom {
	caption: string | null;
	/** Invites that did not fit a place. */
	hiddenInvites: number;
	leader: boolean;
	members: readonly PartyMember[];
	mercs: readonly LineupMerc[];
	open: readonly LineupOpenSlot[];
	queued: boolean;
	seats: number;
	variant: "party" | "lobby";
}

export function partyRoom(status: PartyStatus, party: PartyState): PartyRoom {
	const { hiddenInvites, seats, slots } = partySlots(status);
	const queued = status.queue !== null;
	const lineup = partyLineup(status);
	const byKey = new Map<string, PartySlot>(
		slots.map((slot): [string, PartySlot] => {
			if (slot.kind === "member") {
				return [slot.member.steamId, slot];
			}
			if (slot.kind === "pending") {
				return [`pending:${slot.pending.steamId}`, slot];
			}
			return [`empty:${slot.index}`, slot];
		})
	);
	// A member's ping limit shows only while it blocks a match.
	const limits = blockingLimits(partyMembers(status));
	const mercs = lineup.mercs.map((merc) => {
		const slot = byKey.get(merc.key);
		return slot?.kind === "member"
			? {
					...merc,
					actions: memberActions(slot.member, status, party),
					limitNote: limits.get(slot.member.steamId) ?? null,
				}
			: merc;
	});
	const open = lineup.open.map((place) => {
		const slot = byKey.get(place.key);
		if (slot?.kind === "pending") {
			return { ...place, actions: pendingActions(slot.pending, status, party) };
		}
		return queued
			? place
			: { ...place, onInvite: () => party.openPanel("friends") };
	});
	return {
		caption: lineup.caption,
		hiddenInvites,
		leader: isPartyLeader(status),
		members: partyMembers(status),
		mercs,
		open,
		queued,
		seats,
		variant: lineup.variant,
	};
}
