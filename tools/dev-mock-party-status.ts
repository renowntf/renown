// The party mock's answer (see dev-mock-party.ts): the PartyStatus the site
// reads, built from the state in dev-mock-party-state.ts. EXAMPLE DATA ONLY.
//
// A queue moves from searching to ready in about 20 seconds, so every stage
// of the party bar can be looked at.

import type {
	ConductRecord,
	PartyPlaylistId,
	PartyStatus,
} from "../packages/game-data/src/index";
import { getPortalSnapshot, queueConduct } from "../packages/game-data/src/index";
import {
	inviteMode,
	memberPingFacts,
	pingBlockOf,
	requests,
} from "./dev-mock-matchmaking";
import { CLASSES, ME } from "./dev-mock-party-data";
import { AWAY_LEADER, HANDOVER_SCENARIO, handoverOf } from "./dev-mock-party-lead";
import {
	clearedOf,
	entries,
	rejoinUntil,
	settle,
	state,
} from "./dev-mock-party-state";

function rejoinStatus(): PartyStatus["rejoin"] {
	if (rejoinUntil === null || rejoinUntil <= Date.now() || state.queue) {
		return null;
	}
	const entry = entries()[0];
	return {
		connectAddress: "203.0.113.10:27015",
		entryId: entry?.id ?? null,
		expiresAt: new Date(rejoinUntil).toISOString(),
		label: "Missions SG 1",
		location: "sin",
		mapId: entry?.mapId ?? "mvm_decoy",
		playlistId: "missions",
		serverId: "example-sg-01",
	};
}

// MOCK_CONDUCT=warning: the example merc missed one match 20 minutes ago.
// MOCK_CONDUCT=cooldown: and left a run 3 minutes ago, so the queue is closed.
// Read through the real rules (game-data conduct.ts), as the API answers.
const MOCK_STARTED = Date.now();
const MOCK_OFFENCES: Record<string, ConductRecord[]> = {
	cooldown: [
		{ at: MOCK_STARTED - 20 * 60_000, kind: "no_show" },
		{ at: MOCK_STARTED - 3 * 60_000, kind: "left" },
	],
	warning: [{ at: MOCK_STARTED - 20 * 60_000, kind: "no_show" }],
};

function conductStatus(): PartyStatus["conduct"] {
	const offences = MOCK_OFFENCES[process.env.MOCK_CONDUCT ?? ""];
	return offences ? queueConduct(offences, Date.now()) : null;
}

function queueStatus(
	pingBlock: string | null = null
): PartyStatus["queue"] {
	const { queue } = state;
	if (!queue) {
		return null;
	}
	// No region inside everyone's ping limit: the queue keeps searching.
	const seconds = pingBlock ? 0 : (Date.now() - queue.joinedAt) / 1000;
	const entryId = queue.entryIds[0] ?? entries()[0]?.id ?? null;
	const label =
		entries().find((entry) => entry.id === entryId)?.title ?? "Any mission";
	const base = {
		entryIds: queue.entryIds,
		joinedAt: new Date(queue.joinedAt).toISOString(),
	};
	if (seconds < 6) {
		return {
			...base,
			etaSeconds: null,
			match: null,
			pingBlock,
			position: seconds < 3 ? 2 : 1,
			stage: "searching",
		};
	}
	const match = {
		entryId,
		expiresAt: new Date(queue.joinedAt + 120_000).toISOString(),
		label,
		location: "sin",
		serverId: "example-sg-01",
	};
	if (seconds < 12) {
		return {
			...base,
			etaSeconds: Math.ceil(12 - seconds) + 6,
			match: null,
			position: 1,
			stage: "starting",
		};
	}
	if (seconds < 18) {
		return {
			...base,
			etaSeconds: Math.ceil(18 - seconds),
			match: { ...match, connectAddress: null },
			position: 0,
			stage: "preparing",
		};
	}
	return {
		...base,
		etaSeconds: 0,
		match: { ...match, connectAddress: "203.0.113.10:27015" },
		position: 0,
		stage: "ready",
	};
}

/** The whole party answer, after the invites and the lead have settled. */
export function partyStatus(): PartyStatus {
	settle();
	const { party } = state;
	const now = new Date().toISOString();
	const snapshot = getPortalSnapshot(new Date());
	const members = (party?.members ?? []).map((member) => ({
		away:
			member.steamId === "76561198000000013" ||
			(HANDOVER_SCENARIO && member.steamId === AWAY_LEADER),
		cleared: clearedOf(member.steamId),
		displayName: member.displayName,
		image: member.image,
		leader: member.steamId === party?.leaderId,
		...memberPingFacts(member.steamId, member.steamId === ME.steamId),
		playerClass: CLASSES[member.steamId] ?? null,
		steamId: member.steamId,
		wants: member.wants ?? [],
		you: member.steamId === ME.steamId,
	}));
	return {
		conduct: conductStatus(),
		generatedAt: now,
		invites: state.incoming
			? [
					{
						from: {
							displayName: "Example Pyro",
							image: null,
							steamId: "76561198000000021",
						},
						members: 3,
						partyId: "00000000-0000-4000-8000-000000000002",
						sentAt: now,
					},
				]
			: [],
		lobby: {
			generatedAt: now,
			playlists: snapshot.playlists.map((playlist, index) => ({
				etaSeconds: index === 0 ? null : 90,
				fleet: index === 0 ? "busy" : "idle",
				openSlots: index === 0 ? 2 : 0,
				playlistId: playlist.playlist.id as PartyPlaylistId,
				queued: index === 0 ? 3 : 0,
				servers: index === 0 ? 1 : 0,
			})),
		},
		me: {
			...ME,
			cleared: clearedOf(ME.steamId),
			clearedBefore: clearedOf(ME.steamId, 1),
			playerClass: CLASSES[ME.steamId] ?? null,
		},
		open: true,
		party: party && {
			code: party.code,
			handover: handoverOf(party),
			id: party.id,
			inviteMode: inviteMode(),
			members,
			pending: party.invites.map((invite) => ({
				...invite,
				sentAt: new Date(invite.sentAt).toISOString(),
			})),
			requests: party.leaderId === ME.steamId ? requests : [],
			selection: party.selection,
		},
		queue: queueStatus(pingBlockOf(members)),
		rejoin: rejoinStatus(),
	};
}
