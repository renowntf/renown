// Live counts: how many mercs are queuing and playing, the live servers, and
// each playlist's queue, players and open slots, plus how many have the chat
// open. Shown on top of the chat panel and on the lobby.
//
// The API answers GET /api/renown/live-counts once, then pushes a new
// `LiveCounts` on the topic `live-counts` whenever the queue, a server's
// heartbeat or the number of open chat streams changes it (events.ts).

import { isRecord } from "./lib/numbers";

/** The event the topic `live-counts` carries: the new `LiveCounts`. */
export const LIVE_COUNTS_EVENT = "live-counts.changed";

/** The most servers the counts list, busiest first. */
export const LIVE_SERVERS_MAX = 20;

export interface LiveServerCount {
	/**
	 * When something the server list shows and the counts do not last changed
	 * (its address, its status, its held slots, the queue's too), in ms: a page
	 * that has the list reads it again. It never says what. Missing from an older API.
	 */
	changedAt?: number;
	label: string;
	map: string;
	maxPlayers: number;
	players: number;
	playlistId: string | null;
	serverId: string;
}

export interface LivePlaylistCount {
	/** Open slots on its live servers. */
	openSlots: number;
	playing: number;
	playlistId: string;
	queued: number;
	/** Its live servers. */
	servers: number;
}

export interface LiveCounts {
	/** ISO time of the change. */
	at: string;
	/** Open chat streams on the site. */
	inChat: number;
	playing: number;
	playlists: LivePlaylistCount[];
	/**
	 * Mercs waiting in the queue, each counted once: a merc who waits on two
	 * playlists is in both playlists' numbers and once in this one.
	 */
	queued: number;
	servers: LiveServerCount[];
}

/** What the queue's lobby says about one playlist. */
export interface LiveLobbyPlaylist {
	openSlots: number;
	playlistId: string;
	queued: number;
	servers: number;
}

const whole = (value: number) =>
	Number.isFinite(value) ? Math.max(0, Math.trunc(value)) : 0;

/** The counts from the queue's lobby, the live servers and the chat streams. */
export function buildLiveCounts(input: {
	at: Date;
	inChat: number;
	lobby: readonly LiveLobbyPlaylist[];
	/** Mercs waiting on any playlist, each counted once. */
	queued: number;
	servers: readonly LiveServerCount[];
}): LiveCounts {
	const servers = [...input.servers]
		.map((server) => ({
			...server,
			maxPlayers: whole(server.maxPlayers),
			players: whole(server.players),
		}))
		.sort((a, b) => b.players - a.players || a.label.localeCompare(b.label));
	const playingOn = new Map<string, number>();
	for (const server of servers) {
		if (server.playlistId) {
			playingOn.set(
				server.playlistId,
				(playingOn.get(server.playlistId) ?? 0) + server.players
			);
		}
	}
	const playlists = input.lobby.map((entry) => ({
		openSlots: whole(entry.openSlots),
		playing: playingOn.get(entry.playlistId) ?? 0,
		playlistId: entry.playlistId,
		queued: whole(entry.queued),
		servers: whole(entry.servers),
	}));
	return {
		at: input.at.toISOString(),
		inChat: whole(input.inChat),
		playing: servers.reduce((sum, server) => sum + server.players, 0),
		playlists,
		queued: whole(input.queued),
		servers: servers.slice(0, LIVE_SERVERS_MAX),
	};
}

/** True when two counts show the same (the time aside). */
export function sameLiveCounts(a: LiveCounts | null, b: LiveCounts): boolean {
	return (
		a !== null &&
		JSON.stringify({ ...a, at: "" }) === JSON.stringify({ ...b, at: "" })
	);
}

const num = (value: unknown) => (typeof value === "number" ? whole(value) : 0);
const str = (value: unknown) => (typeof value === "string" ? value : "");

/** The counts from an answer or event, or null when it is not one. */
export function parseLiveCounts(value: unknown): LiveCounts | null {
	if (
		!(
			isRecord(value) &&
			Array.isArray(value.servers) &&
			Array.isArray(value.playlists)
		)
	) {
		return null;
	}
	return {
		at: str(value.at),
		inChat: num(value.inChat),
		playing: num(value.playing),
		playlists: value.playlists.filter(isRecord).map((entry) => ({
			openSlots: num(entry.openSlots),
			playing: num(entry.playing),
			playlistId: str(entry.playlistId),
			queued: num(entry.queued),
			servers: num(entry.servers),
		})),
		queued: num(value.queued),
		servers: value.servers
			.filter(isRecord)
			.slice(0, LIVE_SERVERS_MAX)
			.map((server) => ({
				...(typeof server.changedAt === "number"
					? { changedAt: num(server.changedAt) }
					: {}),
				label: str(server.label),
				map: str(server.map),
				maxPlayers: num(server.maxPlayers),
				players: num(server.players),
				playlistId:
					typeof server.playlistId === "string" ? server.playlistId : null,
				serverId: str(server.serverId),
			})),
	};
}
