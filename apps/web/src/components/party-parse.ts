// Parties and friends from the API: the party answer (members, invites, the
// queue, the way back to the last server) and the Steam friends list. A
// missing or wrong field becomes a default, and an answer that is not one at
// all becomes null.

import type {
	FriendsAnswer,
	FriendsProblem,
	Party,
	PartyCapacity,
	PartyInvite,
	PartyLobbyPlaylist,
	PartyMember,
	PartyPending,
	PartyPlaylistId,
	PartyQueue,
	PartyQueueMatch,
	PartyQueueStage,
	PartyRejoin,
	PartyStatus,
	QueueSelection,
	SteamFriend,
	SteamFriendStatus,
	TfClassId,
} from "@renown/game-data";
import {
	ANY_MISSION,
	cleanRegionPings,
	isServerLocationId,
	PLAYLIST_ID_ORDER,
	parseHandover,
	parseQueueConduct,
} from "@renown/game-data";

import { isoTime, isRecord, parsedList } from "@/lib/api-read";

import {
	parseFriendParty,
	parseInviteMode,
	parsePingLimit,
} from "./party-settings-view";
import { tfClassOf } from "./tf-class";

/** A string, empty ones included, or null. */
function text(value: unknown): string | null {
	return typeof value === "string" ? value : null;
}

function strings(value: unknown): readonly string[] {
	return Array.isArray(value)
		? value.filter((item): item is string => typeof item === "string")
		: [];
}

function count(value: unknown): number | null {
	return typeof value === "number" && Number.isFinite(value)
		? Math.max(0, Math.trunc(value))
		: null;
}

const PLAYLIST_IDS: readonly PartyPlaylistId[] = PLAYLIST_ID_ORDER;
const STAGES: readonly PartyQueueStage[] = [
	"searching",
	"starting",
	"preparing",
	"ready",
];
const FRIEND_STATUSES: readonly SteamFriendStatus[] = [
	"in_tf2",
	"online",
	"away",
	"offline",
];
const PROBLEMS: readonly FriendsProblem[] = ["private", "unavailable", "off"];

/** How many mercs the party holds (party-size.ts); none from an older API. */
function parseCapacity(value: unknown): PartyCapacity | undefined {
	if (!isRecord(value)) {
		return;
	}
	const seats = count(value.seats);
	if (!seats) {
		return;
	}
	const scope =
		value.scope === "mission" || value.scope === "picks" ? value.scope : "any";
	return { scope, seats, title: text(value.title) };
}

function parseSelection(value: unknown): QueueSelection {
	if (!isRecord(value)) {
		return ANY_MISSION;
	}
	return {
		entryIds: strings(value.entryIds),
		pick: value.pick === "uncompleted" ? "uncompleted" : "chosen",
	};
}

/** The proposed class field, under the names an API might send it by. */
function playerClassOf(value: Record<string, unknown>): TfClassId | null {
	return (
		tfClassOf(value.playerClass) ??
		tfClassOf(value.classId) ??
		tfClassOf(value.class)
	);
}

function parseMember(value: unknown): PartyMember | null {
	if (!isRecord(value)) {
		return null;
	}
	const steamId = text(value.steamId);
	if (!steamId) {
		return null;
	}
	return {
		arrivedAt: isoTime(value.arrivedAt),
		away: value.away === true,
		cleared: strings(value.cleared),
		displayName: text(value.displayName) || "Mercenary",
		image: text(value.image),
		leader: value.leader === true,
		pingLimit: parsePingLimit(value.pingLimit),
		pings: cleanRegionPings(value.pings),
		playerClass: playerClassOf(value),
		// Missing from an older API: then nobody has to ready up.
		...(typeof value.queued === "boolean" ? { queued: value.queued } : {}),
		...(typeof value.ready === "boolean" ? { ready: value.ready } : {}),
		steamId,
		wants: strings(value.wants),
		you: value.you === true,
	};
}

function parsePending(value: unknown): PartyPending | null {
	if (!isRecord(value)) {
		return null;
	}
	const steamId = text(value.steamId);
	if (!steamId) {
		return null;
	}
	return {
		displayName: text(value.displayName) || "Mercenary",
		image: text(value.image),
		sentAt: text(value.sentAt) ?? "",
		steamId,
		...(value.yours === true ? { yours: true } : {}),
	};
}

function parseParty(value: unknown): Party | null {
	if (!isRecord(value)) {
		return null;
	}
	const id = text(value.id);
	const members = parsedList(value.members, parseMember);
	if (!id || members.length === 0) {
		return null;
	}
	return {
		code: text(value.code) ?? "",
		handover: parseHandover(value.handover),
		id,
		inviteMode: parseInviteMode(value.inviteMode),
		members,
		pending: parsedList(value.pending, parsePending),
		requests: parsedList(value.requests, parsePending),
		selection: parseSelection(value.selection),
	};
}

function parseInvite(value: unknown): PartyInvite | null {
	if (!(isRecord(value) && isRecord(value.from))) {
		return null;
	}
	const partyId = text(value.partyId);
	const steamId = text(value.from.steamId);
	if (!(partyId && steamId)) {
		return null;
	}
	return {
		from: {
			displayName: text(value.from.displayName) || "Mercenary",
			image: text(value.from.image),
			steamId,
		},
		members: count(value.members) ?? 1,
		partyId,
		sentAt: text(value.sentAt) ?? "",
	};
}

function parseMatch(value: unknown): PartyQueueMatch | null {
	if (!isRecord(value)) {
		return null;
	}
	const expiresAt = text(value.expiresAt);
	const serverId = text(value.serverId);
	if (!(expiresAt && serverId)) {
		return null;
	}
	return {
		connectAddress: text(value.connectAddress) || null,
		entryId: text(value.entryId) || null,
		expiresAt,
		label: text(value.label) ?? "",
		location: isServerLocationId(value.location) ? value.location : null,
		pingUrl: text(value.pingUrl),
		serverId,
	};
}

/**
 * The way back to the last team, or null. The address goes into a
 * steam://connect link, so it must be a plain host and port.
 */
export function parseRejoin(value: unknown): PartyRejoin | null {
	if (!isRecord(value)) {
		return null;
	}
	const connectAddress = text(value.connectAddress);
	const expiresAt = text(value.expiresAt);
	const serverId = text(value.serverId);
	const playlistId = PLAYLIST_IDS.find(
		(candidate) => candidate === value.playlistId
	);
	if (
		!(
			connectAddress &&
			/^[A-Za-z0-9.-]{1,120}:[0-9]{1,5}$/.test(connectAddress) &&
			expiresAt &&
			Number.isFinite(Date.parse(expiresAt)) &&
			serverId &&
			playlistId
		)
	) {
		return null;
	}
	return {
		connectAddress,
		entryId: text(value.entryId) || null,
		expiresAt,
		label: text(value.label) || "your last server",
		location: isServerLocationId(value.location) ? value.location : null,
		mapId: text(value.mapId) ?? "",
		pingUrl: text(value.pingUrl),
		playlistId,
		serverId,
	};
}

function parseQueue(value: unknown): PartyQueue | null {
	if (!isRecord(value)) {
		return null;
	}
	const stage = STAGES.find((candidate) => candidate === value.stage);
	if (!stage) {
		return null;
	}
	return {
		entryIds: strings(value.entryIds),
		etaSeconds: count(value.etaSeconds),
		joinedAt: text(value.joinedAt) ?? "",
		match: parseMatch(value.match),
		pingBlock: text(value.pingBlock),
		position: count(value.position) ?? 0,
		stage,
	};
}

function parseLobbyPlaylist(value: unknown): PartyLobbyPlaylist | null {
	if (!isRecord(value)) {
		return null;
	}
	const playlistId = PLAYLIST_IDS.find(
		(candidate) => candidate === value.playlistId
	);
	if (!playlistId) {
		return null;
	}
	const fleet =
		value.fleet === "idle" ||
		value.fleet === "starting" ||
		value.fleet === "busy"
			? value.fleet
			: "off";
	return {
		etaSeconds: count(value.etaSeconds),
		fleet,
		openSlots: count(value.openSlots) ?? 0,
		playlistId,
		queued: count(value.queued) ?? 0,
		servers: count(value.servers) ?? 0,
	};
}

/** A party answer, or null when it is not one (an older or broken API). */
export function parsePartyStatus(value: unknown): PartyStatus | null {
	if (!(isRecord(value) && isRecord(value.me))) {
		return null;
	}
	const steamId = text(value.me.steamId);
	if (!steamId || typeof value.open !== "boolean") {
		return null;
	}
	const lobby = isRecord(value.lobby) ? value.lobby : {};
	const capacity = parseCapacity(value.capacity);
	return {
		...(capacity ? { capacity } : {}),
		// A warning or a queue cooldown (conduct.ts); none from an older API.
		conduct: parseQueueConduct(value.conduct),
		generatedAt: text(value.generatedAt) ?? new Date().toISOString(),
		invites: parsedList(value.invites, parseInvite),
		lobby: {
			generatedAt: text(lobby.generatedAt) ?? "",
			playlists: parsedList(lobby.playlists, parseLobbyPlaylist),
		},
		me: {
			cleared: strings(value.me.cleared),
			// Earlier rounds only (rotation-clears.ts); none from an older API.
			clearedBefore: strings(value.me.clearedBefore),
			displayName: text(value.me.displayName) || "Mercenary",
			image: text(value.me.image),
			playerClass: playerClassOf(value.me),
			steamId,
		},
		open: value.open,
		party: parseParty(value.party),
		queue: parseQueue(value.queue),
		rejoin: parseRejoin(value.rejoin),
		// Who is in a wave (#208); none from an older API.
		waveBlock: text(value.waveBlock),
	};
}

function parseFriend(value: unknown): SteamFriend | null {
	if (!isRecord(value)) {
		return null;
	}
	const steamId = text(value.steamId);
	if (!steamId) {
		return null;
	}
	return {
		displayName: text(value.displayName) || "Steam friend",
		image: text(value.image),
		inParty: value.inParty === true,
		invited: value.invited === true,
		// Renown's own records (friend-history.ts); none from an older API.
		lastPlayedAt: isoTime(value.lastPlayedAt),
		level: count(value.level) || null,
		onRenown: value.onRenown === true,
		party: parseFriendParty(value.party),
		playedTogether: count(value.playedTogether) ?? 0,
		status:
			FRIEND_STATUSES.find((candidate) => candidate === value.status) ??
			"offline",
		steamId,
		takesInvites: value.takesInvites !== false,
	};
}

/** A friends answer, or null when it is not one. */
export function parseFriendsAnswer(value: unknown): FriendsAnswer | null {
	if (!(isRecord(value) && Array.isArray(value.friends))) {
		return null;
	}
	return {
		friends: parsedList(value.friends, parseFriend),
		more: count(value.more) ?? 0,
		problem: PROBLEMS.find((candidate) => candidate === value.problem) ?? null,
	};
}
