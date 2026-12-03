// Who leads the mock party (see dev-mock-party.ts): mission suggestions and
// the handover of an away leader (game-data party-lead.ts). Example data
// only, kept in memory until the mock stops.
//
//   MOCK_PARTY=handover   Example Heavy leads the Big Squad party and is
//                         away. 15 seconds after the site first asks for the
//                         party (MOCK_HANDOVER_AFTER=<seconds> to change it),
//                         the lead passes to the example merc, and the other
//                         mercs' suggestions show in the picker as the new
//                         leader sees them.

import type {
	PartyHandover,
	PlaylistEntry,
} from "../packages/game-data/src/index";
import {
	HANDOVER_NOTICE_MS,
	PARTY_MAX_WANTS,
} from "../packages/game-data/src/index";

type LeadMember = {
	displayName: string;
	steamId: string;
	wants?: string[];
};

type LeadParty = {
	handover?: {
		at: number;
		reason: PartyHandover["reason"];
		from: LeadMember;
		to: LeadMember;
	} | null;
	leaderId: string;
	members: LeadMember[];
};

export const HANDOVER_SCENARIO = process.env.MOCK_PARTY === "handover";
/** The example leader who walks away in MOCK_PARTY=handover. */
export const AWAY_LEADER = "76561198000000011";
const HANDOVER_AFTER_MS =
	Number(process.env.MOCK_HANDOVER_AFTER ?? "15") * 1000 || 15_000;
/** When the site first asked for the party: the handover counts from then. */
let firstAsk: number | null = null;

/**
 * EXAMPLE DATA: the maps each example merc suggests. Each becomes the first
 * mission of that map in rotation, or a mission by place when the map is
 * not in rotation today.
 */
const EXAMPLE_WANTS: Readonly<Record<string, readonly string[]>> = {
	"76561198000000011": ["mvm_mannhattan", "mvm_rottenburg"],
	"76561198000000012": ["mvm_mannhattan"],
	"76561198000000013": ["mvm_mannhattan", "mvm_decoy"],
	"76561198000000015": ["mvm_coaltown"],
	"76561198000000099": ["mvm_decoy"],
};

/** Fills in the example suggestions of the mercs who have none yet. */
export function seedWants(
	members: LeadMember[],
	entries: readonly PlaylistEntry[]
): void {
	const missions = entries.filter((entry) => entry.id.startsWith("missions:"));
	for (const member of members) {
		const maps = EXAMPLE_WANTS[member.steamId];
		if (!maps || member.wants) {
			continue;
		}
		member.wants = maps.map(
			(mapId, index) =>
				(
					missions.find((entry) => entry.mapId === mapId) ??
					missions[index] ??
					entries[0]
				)?.id ?? ""
		);
	}
}

/** MOCK_PARTY=handover: the away leader hands the lead on after a while. */
export function settleLead(party: LeadParty, meId: string): void {
	if (!HANDOVER_SCENARIO || party.leaderId !== AWAY_LEADER) {
		return;
	}
	firstAsk ??= Date.now();
	if (Date.now() - firstAsk < HANDOVER_AFTER_MS) {
		return;
	}
	const from = party.members.find((member) => member.steamId === AWAY_LEADER);
	const to = party.members.find((member) => member.steamId === meId);
	if (from && to) {
		party.handover = { at: Date.now(), from, reason: "away", to };
		party.leaderId = meId;
	}
}

/** Records a promotion, as the API does. */
export function notePromotion(party: LeadParty, toId: string): void {
	const from = party.members.find(
		(member) => member.steamId === party.leaderId
	);
	const to = party.members.find((member) => member.steamId === toId);
	if (from && to && from !== to) {
		party.handover = { at: Date.now(), from, reason: "promoted", to };
	}
}

/** The last change of leader while it is news. */
export function handoverOf(party: LeadParty): PartyHandover | null {
	const { handover } = party;
	if (!handover || Date.now() - handover.at >= HANDOVER_NOTICE_MS) {
		return null;
	}
	const named = (member: LeadMember) => ({
		displayName: member.displayName,
		steamId: member.steamId,
	});
	return {
		at: new Date(handover.at).toISOString(),
		from: named(handover.from),
		reason: handover.reason,
		to: named(handover.to),
	};
}

/** A suggestion or taking one back, with the API's refusals. */
export function applyWant(
	party: LeadParty | null,
	meId: string,
	body: Record<string, unknown>,
	entryIds: readonly string[]
): string | null {
	const entryId = String(body.entryId ?? "");
	const on = body.want === true;
	const me = party?.members.find((member) => member.steamId === meId);
	if (!(party && me)) {
		return "You are not in a party";
	}
	if (on && party.members.length < 2) {
		return "Suggestions go to a party leader. Invite friends first.";
	}
	if (on && party.leaderId === meId) {
		return "You lead the party. Pick the mission instead.";
	}
	if (on && !entryIds.includes(entryId)) {
		return "That mission is not in rotation now";
	}
	const current = (me.wants ?? []).filter((id) => entryIds.includes(id));
	const wants = on
		? [...new Set([...current, entryId])]
		: current.filter((id) => id !== entryId);
	if (wants.length > PARTY_MAX_WANTS) {
		return `You can suggest ${PARTY_MAX_WANTS} missions at a time. Take one back first.`;
	}
	me.wants = wants;
	return null;
}
