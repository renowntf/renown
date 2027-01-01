import type {
	LobbyState,
	PartyQueue,
	PartyRejoin,
	PlaylistId,
	QueueConduct,
	QueueStatus,
	RegionPingMap,
} from "@renown/game-data";

/**
 * MongoDB removes a ticket this long after its last refresh. It is longer
 * than a hold, so a held slot outlives a closed browser tab.
 */
export const TICKET_TTL_MS = 600_000;

/** The times and limits of the queue, as an object so that tests can change them. */
export const queueTuning = {
	/** The lobby is worked out at most this often for those not in the queue. */
	lobbyMs: 2000,
	/** A player can join, move and leave this often in ten seconds. */
	changesPerWindow: 6,
	/** One player can have this many servers started in a day. */
	playerWakesPerDay: 6,
	/** One player can have this many servers started in an hour. */
	playerWakesPerHour: 2,
	/**
	 * A player who asks again within this time gets the last answer. A browser
	 * asks every 4 seconds, so only a flood of requests meets this.
	 */
	statusMs: 1500,
	/**
	 * A server is started only for a player who waited this long. A start is
	 * billed for an hour, so a misclick must not cause one.
	 */
	wakeAfterMs: 8000,
};
export const CHANGE_WINDOW_MS = 10_000;
export const HOUR_MS = 3_600_000;
export const DAY_MS = 86_400_000;
/** The same fleet failure is logged at most this often. */
export const FLEET_LOG_EVERY_MS = 60_000;
/** Above this many remembered players the old entries are dropped. */
export const MEMORY = 2000;
/**
 * An order whose party is gone is dropped this long after its mission came
 * up, so the server is free for the next party.
 */
export const ORDER_IDLE_MS = 120_000;
/** A mission a server failed to load is not ordered from it for this long. */
export const BLOCK_MS = 1_800_000;

/** The signed-in player behind a queue request. */
export type QueuePlayer = {
	displayName: string;
	/** The player's own ping limit (matchmaking-settings.ts); null: default. */
	pingLimit?: number | null;
	/** The player's latest ping to each region, when the browser sent one. */
	pings?: RegionPingMap | null;
	steamId: string;
	userId: string;
};

/** What a party asks the queue for. */
export type QueueRequest = {
	/** The missions to wait for, best first. Empty means any mission. */
	entryIds: readonly string[];
	/**
	 * False keeps the tickets off servers in a run already in progress.
	 * Missing means true (short-handed.ts).
	 */
	joinInProgress?: boolean;
	/** Set for a party of two or more: its tickets are seated together. */
	partyId: string | null;
	/** The playlists to wait on. */
	playlistIds: readonly PlaylistId[];
};

/** The queue as the party endpoints show it. */
export type QueueDetail = {
	/** The player's standing with the queue (conduct.ts); null for a visitor. */
	conduct: QueueConduct | null;
	lobby: LobbyState;
	/** The party the ticket was queued for, or null for a player alone. */
	partyId: string | null;
	queue: PartyQueue | null;
	/** The server that holds a slot for the player's crew, if one does. */
	rejoin: PartyRejoin | null;
};

/** One look at the queue, in the shapes of both kinds of endpoint. */
export type QueueLook = {
	detail: QueueDetail;
	/**
	 * When the start failed of the only server this player could get. They
	 * wait for nothing (queue-give-up.ts).
	 */
	startFailedAt?: number;
	status: QueueStatus;
};

/** A look remembered for a player, and when it was made. */
export type QueueAnswer = QueueLook & { at: number };

/** The key of the order placed for a player who queued alone. */
export function soloKey(steamId: string): string {
	return `solo:${steamId}`;
}
