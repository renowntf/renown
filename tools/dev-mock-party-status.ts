// The party mock's answer (see dev-mock-party.ts): the PartyStatus the site
// reads, built from the state in dev-mock-party-state.ts. EXAMPLE DATA ONLY.
//
// A queue moves from searching to ready in about 20 seconds, so every stage
// of the party bar can be looked at. Then the other mercs of the party
// arrive on the match one at a time (`arrivedAt`).

import type {
	ConductRecord,
	PartyPlaylistId,
	PartyStatus,
} from "../packages/game-data/src/index";
import {
	getPortalSnapshot,
	partyCapacity,
	queueConduct,
} from "../packages/game-data/src/index";
import {
	inviteMode,
	memberPingFacts,
	pingBlockOf,
	requests,
} from "./dev-mock-matchmaking";
import { CLASSES, ME } from "./dev-mock-party-data";
import {
	AWAY_LEADER,
	HANDOVER_SCENARIO,
	handoverOf,
} from "./dev-mock-party-lead";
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
	return offences
		? { ...queueConduct(offences, Date.now()), counts: true }
		: null;
}

/** EXAMPLE DATA: the seconds after joining the queue at which each stage
 * starts (searching starts at 0). */
const STAGE_STARTS = { preparing: 12, ready: 18, starting: 6 } as const;
/** EXAMPLE DATA: the seconds between two mercs arriving on a ready match. */
const ARRIVAL_GAP = 4;

/** The example mercs the mock marks away. */
function isAway(steamId: string) {
	return (
		steamId === "76561198000000013" ||
		(HANDOVER_SCENARIO && steamId === AWAY_LEADER)
	);
}

/**
 * When each member's game client joined the party's server, as the API
 * answers `arrivedAt` (ISO 8601 UTC), by Steam ID: nobody before the queue
 * is ready, and nobody once the party left the queue. The other mercs, in
 * party order and leaving out the away ones, arrive ARRIVAL_GAP seconds
 * apart from the moment the stage became ready, and keep that time. The
 * signed-in merc never arrives (the mock opens no TF2). EXAMPLE DATA.
 */
function arrivalTimes(
	steamIds: readonly string[],
	queue: PartyStatus["queue"]
): Map<string, string> {
	const times = new Map<string, string>();
	if (!(state.queue && queue?.match?.connectAddress)) {
		return times;
	}
	const ready = state.queue.joinedAt + STAGE_STARTS.ready * 1000;
	const arriving = steamIds.filter(
		(steamId) => steamId !== ME.steamId && !isAway(steamId)
	);
	for (const [index, steamId] of arriving.entries()) {
		const at = ready + (index + 1) * ARRIVAL_GAP * 1000;
		if (at <= Date.now()) {
			times.set(steamId, new Date(at).toISOString());
		}
	}
	return times;
}

function queueStatus(pingBlock: string | null = null): PartyStatus["queue"] {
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
	if (seconds < STAGE_STARTS.starting) {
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
	if (seconds < STAGE_STARTS.preparing) {
		return {
			...base,
			etaSeconds:
				Math.ceil(STAGE_STARTS.preparing - seconds) +
				STAGE_STARTS.ready -
				STAGE_STARTS.preparing,
			match: null,
			position: 1,
			stage: "starting",
		};
	}
	if (seconds < STAGE_STARTS.ready) {
		return {
			...base,
			etaSeconds: Math.ceil(STAGE_STARTS.ready - seconds),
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
		away: isAway(member.steamId),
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
	const queue = queueStatus(pingBlockOf(members));
	const arrivedAt = arrivalTimes(
		members.map((member) => member.steamId),
		queue
	);
	return {
		capacity: partyCapacity(
			snapshot.playlists,
			party?.selection ?? { entryIds: [] }
		),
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
			members: members.map((member) => ({
				...member,
				arrivedAt: arrivedAt.get(member.steamId) ?? null,
			})),
			pending: party.invites.map((invite) => ({
				...invite,
				sentAt: new Date(invite.sentAt).toISOString(),
			})),
			requests: party.leaderId === ME.steamId ? requests : [],
			selection: party.selection,
		},
		queue,
		rejoin: rejoinStatus(),
	};
}
