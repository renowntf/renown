import type {
	PlaylistEntry,
	PlaylistId,
	RegionPingMap,
} from "@renown/game-data";
import type { StoredServerHeartbeat } from "./domain";

/**
 * How long a held slot waits for its player to join the server. A cold start
 * of TF2 and the map download take a few minutes.
 */
export const MATCH_HOLD_MS = 300_000;

/**
 * Once the game server says the player arrived, the hold lasts this much
 * longer: the player still picks a team, and the server counts players on a
 * team in its next report, which comes every 30 seconds.
 */
export const JOIN_SETTLE_MS = 45_000;

/**
 * A ticket nobody refreshed for this long is passed over: it gets no slot and
 * no server is started for it. It keeps its place for when its browser asks
 * again, until the database drops it.
 */
export const TICKET_IDLE_MS = 30_000;

/**
 * A party waits this long, from their last ask, for a member whose browser
 * went quiet without closing the page (matchmaking-line.ts). A browser slows
 * the timers of a hidden tab to one a minute, so one such ask always fits.
 */
export const PARTY_WAIT_MS = 90_000;

/**
 * Players are seated only on a server that reported this recently. A server
 * reports every 30 seconds, so one that missed two reports may be gone.
 */
export const SEAT_FRESH_MS = 75_000;

/**
 * How long a server gets to load the mission a party was seated for. After
 * that the slots are let go and the party waits again. It is longer than a
 * server report stays current (ONLINE_WINDOW_MS, 3 minutes), so a server
 * whose first reports after a reload were held up still confirms in time.
 */
export const PREPARE_MS = 240_000;

/** What a waiting player is told a mission load takes, in seconds. */
export const PREPARE_ETA_SECONDS = 45;

/** How many waiting mercs a ticket lists by name. */
export const LISTED_MERCS = 10;

/**
 * A server holds the slots of the last run's mercs for this long at most,
 * whatever it says. The plugin holds them for 5 minutes by default.
 */
export const CREW_HOLD_MAX_MS = 900_000;

export type StoredQueueMatch = {
	/**
	 * When the game server said the merc arrived. A hold that ends without it
	 * is a missed match (services/queue-conduct.ts).
	 */
	arrivedAt?: Date | null;
	connectAddress: string;
	/** The mission the slot is for, when the queue knows it. */
	entryId?: string | null;
	expiresAt: Date;
	/** Set when the slot is in a run already in progress (short-handed.ts). */
	inProgress?: { wave: number; waves: number } | null;
	label: string;
	/** Where the server runs and how a browser times its ping, when known. */
	location?: string | null;
	pingUrl?: string | null;
	/**
	 * How many players the server reported when the slot was held. Players it
	 * reports beyond that are taken to be the ones the slots were held for.
	 */
	playersAtHold?: number;
	/**
	 * Set while the server still has to load `entryId`. The player cannot
	 * join yet, and the hold starts over once the mission is up.
	 */
	preparingSince?: Date | null;
	serverId: string;
};

export type StoredQueueTicket = {
	/** The Steam ID, so a player holds one ticket at most. */
	_id: string;
	/**
	 * When the player's page said it was closing. The next ask clears it, so
	 * a reload keeps everything.
	 */
	closedAt?: Date | null;
	displayName: string;
	/**
	 * The missions the ticket waits for, best first. Empty or missing means
	 * any mission of its playlists.
	 */
	entryIds?: readonly string[] | null;
	/** MongoDB removes the ticket after this time. */
	expiresAt: Date;
	joinedAt: Date;
	/**
	 * False keeps the ticket off servers in a run already in progress.
	 * Missing means true, the default.
	 */
	joinInProgress?: boolean | null;
	match?: StoredQueueMatch | null;
	/** Tickets of one party share this and are seated on one server. */
	partyId?: string | null;
	/**
	 * The player's own ping limit in ms (matchmaking-settings.ts). Null or
	 * missing: DEFAULT_PING_LIMIT.
	 */
	pingLimit?: number | null;
	/** The player's latest ping to each region. Missing: no data. */
	pings?: RegionPingMap | null;
	/** When `pings` came, for the limit on reports. */
	pingsAt?: Date | null;
	/**
	 * The server the player was on as they queued, and when it last reported
	 * them. Playing on there keeps the ticket; joining any other server
	 * without a match on it ends the search (services/queue-leave.ts).
	 */
	playing?: { seenAt: Date; serverId: string } | null;
	/** The first playlist the ticket waits on. */
	playlistId: PlaylistId;
	/** Every playlist the ticket waits on. Missing means `playlistId` only. */
	playlistIds?: readonly PlaylistId[] | null;
	/** The last time the player's browser asked about the ticket. */
	seenAt: Date;
	/**
	 * The last ask came later than TICKET_IDLE_MS after the one before: a
	 * hidden tab whose timers the browser slows down (matchmaking-line.ts).
	 */
	slow?: boolean | null;
	userId: string;
};

/**
 * What the queue told a game server to run. The server asks for it with its
 * id, loads `entryId` while it is empty, and takes its following missions
 * from `wanted` for as long as the party plays on it.
 */
export type StoredServerOrder = {
	/** The id of the game server. */
	_id: string;
	createdAt: Date;
	entryId: string;
	/** MongoDB removes the order after this time. */
	expiresAt: Date;
	/** Set once the server runs `entryId`. */
	fulfilledAt?: Date | null;
	partyId?: string | null;
	playlistId: PlaylistId;
	/** The missions the seated party wants, best first. */
	wanted: readonly string[];
};

/** A slot on a live server. */
export type Seat = {
	connectAddress: string;
	/** The mission the server runs or is told to run, when known. */
	entryId: string | null;
	/** Set when the seat is in a run already in progress. */
	inProgress: { wave: number; waves: number } | null;
	label: string;
	/** Where the server runs and how a browser times its ping, when known. */
	location: string | null;
	pingUrl: string | null;
	/**
	 * Set when the seat needs the server to load another mission first: the
	 * missions to order from it, the first one now.
	 */
	order: readonly string[] | null;
	/** How many players the server reported when the slot was given out. */
	players: number;
	/** True while the server still has to load `entryId`. */
	preparing: boolean;
	serverId: string;
};

export type OpenServer = {
	/**
	 * An empty server of another playlist that this one may take over: the
	 * servers form one pool. A party seated on it orders it to switch
	 * playlist and load their mission first.
	 */
	borrowed: boolean;
	connectAddress: string;
	/**
	 * Mercs of the server's last run whose slots it holds. Their slots are
	 * not in `freeSlots`: only they can take them.
	 */
	crew: Set<string>;
	entryId: string | null;
	/**
	 * True while a squad gathers between runs: the server has mercs, held
	 * slots or a crew coming back, and no run under way. Its seats are filled
	 * before an empty server's, so the squad starts full.
	 */
	forming: boolean;
	freeSlots: number;
	/** Empty, promised to nobody and under no order: it can load any mission. */
	idle: boolean;
	/** Set while the server is in a run already in progress. */
	inProgress: { wave: number; waves: number } | null;
	label: string;
	/** The Alchemy location id, when the server says: its region for pings. */
	location: string | null;
	/** Parties that hold slots on the server. */
	parties: Set<string>;
	pingUrl: string | null;
	players: number;
	serverId: string;
	/**
	 * True while the server is mid-run and short a merc who left: its holes
	 * are filled before other servers.
	 */
	shortHanded: boolean;
	/** True while the server loads the mission of an order. */
	switching: boolean;
	/**
	 * The server follows a playlist (it reports one), so it loads a mission
	 * it is ordered to. A server off every playlist, such as an AOT server
	 * on its own map, never changes mission by itself: it is no server to
	 * send a party for another mission to.
	 */
	takesOrders: boolean;
};

/** What a plan knows beyond the tickets and the servers. */
export type PlanContext = {
	/**
	 * `serverId:entryId` pairs that failed to load lately. No party is sent
	 * there for that mission again for a while.
	 */
	blocked?: ReadonlySet<string>;
	/**
	 * A drop-in playlist (free-for-all Expeditions): any server of it will
	 * do, whatever map it runs, mid-run or not, and of the servers with room
	 * for the whole group the lowest worst ping wins. No missions are
	 * ordered and no short-handed run comes first.
	 */
	dropIn?: boolean;
	/**
	 * The missions of the playlist's current window. Without them a ticket
	 * that names missions is seated like one that names none.
	 */
	entries?: readonly PlaylistEntry[];
	orders?: readonly StoredServerOrder[];
	/** Tickets that got a slot on another playlist in this pass. */
	skip?: ReadonlySet<string>;
	/**
	 * Servers another playlist seated mercs on in this pass, its own ones and
	 * those it takes over. Nobody is seated on them here.
	 */
	taken?: ReadonlySet<string>;
	/**
	 * The most mercs one match of the playlist's current window holds
	 * (`teamSize`: 6, or 10 with Big Squad). A server never gets more seats
	 * than this, whatever `maxPlayers` it reports. Missing means no cap.
	 */
	teamSize?: number;
};

export type QueueSnapshot = {
	/** The servers a merc in line is banned from, by Steam ID: the bans of
	 * single servers only. */
	banned?: ReadonlyMap<string, readonly string[]>;
	/** Game servers that reported in the online window. */
	heartbeats: readonly StoredServerHeartbeat[];
	/** Tickets with a slot that is still held, on any playlist. */
	held: readonly StoredQueueTicket[];
	/** The tickets in line (matchmaking-line.ts), oldest first. */
	tickets: readonly StoredQueueTicket[];
};

export type PlaylistPlan = {
	/**
	 * The players of `unseated` whose party waits for a member who went quiet
	 * (matchmaking-line.ts). No server is started for them yet.
	 */
	awaiting: ReadonlySet<string>;
	/** Free slots on the live servers before `seats` are taken. */
	openSlots: number;
	/**
	 * `servers`, and the fresh servers of the pool that could take the
	 * playlist over once they are free: busy, promised or mid-run ones too.
	 */
	pool: number;
	/** The slot each waiting player gets now, by Steam ID. */
	seats: ReadonlyMap<string, Seat>;
	/**
	 * Live servers on the playlist, full ones included, and the empty
	 * servers of other playlists it may take over.
	 */
	servers: number;
	/** Players still waiting after `seats`, oldest first. */
	unseated: readonly StoredQueueTicket[];
	/** Players waiting before `seats`, oldest first. */
	waiting: readonly StoredQueueTicket[];
};
