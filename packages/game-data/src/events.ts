// The live event stream: the API pushes what changed instead of the site
// asking again and again. One stream per browser tab,
// GET /api/renown/events?topics=chat,live-counts&tab=<id>, as Server-Sent
// Events. Each message is one `RenownStreamEvent` as JSON; its SSE id is the
// event id, so a reconnect sends Last-Event-ID and gets what it missed from
// the last few minutes.
//
// Topics:
//   public, anyone:    servers, surges, goals, rotation, chat,
//                      live-counts, watch, watch:<serverId>, ratings:<entryId>
//   the signed-in merc only: queue:me, notifications:me, chat:me,
//                      support:me (their tickets and support chat; any
//                      signed-in account, Steam or not)
//   members only:      party:<partyId>, trade:<tradeId>, live:<serverId>
//                      (the mercs in that match, live-watch.ts)
//   admins only:       tickets (every support ticket, for the control room)
//
// This file imports nothing, so the API and the site keep the same copy.

/** Topics anyone may follow, with no parameter. */
export const EVENT_PUBLIC_TOPICS = [
	"servers",
	"surges",
	"goals",
	"rotation",
	"chat",
	"live-counts",
	"watch",
] as const;
export type EventPublicTopic = (typeof EVENT_PUBLIC_TOPICS)[number];

/** Topics with a parameter anyone may follow. */
export const EVENT_PUBLIC_FAMILIES = ["watch", "ratings"] as const;
/** Topics only the signed-in merc's own stream gets (`queue:me`). */
export const EVENT_SELF_FAMILIES = [
	"queue",
	"notifications",
	"chat",
	"support",
] as const;
/** Topics only members of the party or trade get. */
export const EVENT_MEMBER_FAMILIES = ["party", "trade", "live"] as const;

/** Topics only an admin with a passed second step gets. */
export const EVENT_STAFF_TOPICS = ["tickets"] as const;

export type EventTopicAccess = "public" | "self" | "member" | "staff";

/** The most topics one stream follows. */
export const EVENT_TOPICS_MAX = 16;
/** A comment line this often keeps proxies from closing a quiet stream. */
export const EVENT_HEARTBEAT_MS = 25_000;
/** How far back a reconnect can resume with Last-Event-ID. */
export const EVENT_RESUME_MS = 300_000;
/**
 * Open streams: per signed-in merc or guest address (`perUser`), per network
 * address whoever is signed in there (`perAddress`, wider, as a household
 * shares one), and in total.
 */
export const EVENT_STREAM_LIMITS = {
	perAddress: 24,
	perUser: 6,
	total: 2000,
} as const;

/** One pushed event as the stream sends it. */
export interface RenownStreamEvent<T = unknown> {
	data: T;
	/** Increasing; also the SSE id. */
	id: string;
	/** The topic as the stream asked for it (`queue:me`, not the Steam ID). */
	topic: string;
	/** What happened, for example `chat.line`. */
	type: string;
}

/** The first message of every stream: what it follows, after the checks. */
export const EVENT_READY = "stream.ready";
/**
 * Sent instead of the missed events when Last-Event-ID is older than the
 * resume window (or from before an API restart): fetch again, then go on.
 */
export const EVENT_RESET = "stream.reset";

const PARAM = /^[A-Za-z0-9_-]{1,64}$/;

/** Who may follow a topic, or null for a topic that does not exist. */
export function eventTopicAccess(topic: string): EventTopicAccess | null {
	if ((EVENT_PUBLIC_TOPICS as readonly string[]).includes(topic)) {
		return "public";
	}
	if ((EVENT_STAFF_TOPICS as readonly string[]).includes(topic)) {
		return "staff";
	}
	const split = topic.indexOf(":");
	if (split <= 0) {
		return null;
	}
	const family = topic.slice(0, split);
	const param = topic.slice(split + 1);
	if ((EVENT_SELF_FAMILIES as readonly string[]).includes(family)) {
		return param === "me" ? "self" : null;
	}
	if (!PARAM.test(param)) {
		return null;
	}
	if ((EVENT_PUBLIC_FAMILIES as readonly string[]).includes(family)) {
		return "public";
	}
	if ((EVENT_MEMBER_FAMILIES as readonly string[]).includes(family)) {
		return "member";
	}
	return null;
}

/**
 * The topics of a `topics=` query: comma separated, known, no repeats, at
 * most `EVENT_TOPICS_MAX`. Null when any of them is not a topic.
 */
export function parseEventTopics(
	query: string | null | undefined
): string[] | null {
	const topics = [
		...new Set(
			(query ?? "")
				.split(",")
				.map((topic) => topic.trim())
				.filter(Boolean)
		),
	];
	if (topics.length === 0 || topics.length > EVENT_TOPICS_MAX) {
		return null;
	}
	return topics.every((topic) => eventTopicAccess(topic) !== null)
		? topics
		: null;
}

/** One stream message, or null when it is not one. */
export function parseStreamEvent(text: string): RenownStreamEvent | null {
	try {
		const value = JSON.parse(text) as Partial<RenownStreamEvent>;
		return value &&
			typeof value === "object" &&
			typeof value.id === "string" &&
			typeof value.topic === "string" &&
			typeof value.type === "string"
			? { data: value.data, id: value.id, topic: value.topic, type: value.type }
			: null;
	} catch {
		return null;
	}
}

/**
 * On the merc's own `queue:me`: their party, their invites or their place in
 * the queue changed. It carries nothing: the site asks for both again.
 */
export const QUEUE_EVENT = "queue.changed";

/**
 * On the merc's own `queue:me`: a game server said their run ended, so the
 * end screen, the countdown and the lobby to continue with are there to
 * read. It carries nothing: the site asks for the post-match state again.
 */
export const POST_MATCH_EVENT = "post-match.changed";

/**
 * On `surges`: the plan of surge events changed (an admin's start, cancel or
 * settings, or a Flash Rush). It carries nothing: ask for the plan again.
 */
export const SURGES_EVENT = "surges.changed";

/**
 * On the merc's own `queue:me`: a game server reported them joined
 * (`inGame` true) or gone (false). The site asks for the match bar, the
 * server list, the queue and the party again at once (#1).
 */
export const PRESENCE_EVENT = "presence.changed";

export interface PresenceEventData {
	inGame: boolean;
	serverId: string;
}

/** The data of a presence event, or null when it is not one. */
export function parsePresenceEvent(value: unknown): PresenceEventData | null {
	if (typeof value !== "object" || value === null) {
		return null;
	}
	const { inGame, serverId } = value as Partial<PresenceEventData>;
	return typeof inGame === "boolean" && typeof serverId === "string"
		? { inGame, serverId }
		: null;
}

/**
 * On `support:me` and on the admins' `tickets`: a support ticket opened, got
 * a message or changed its status. It carries the number and no text: the
 * page asks for the ticket again, and that read checks whose it is.
 */
export const TICKET_EVENT = "ticket.changed";

export interface TicketEventData {
	number: number;
}

/** The data of a ticket event, or null when it is not one. */
export function parseTicketEvent(value: unknown): TicketEventData | null {
	const number = (value as Partial<TicketEventData> | null)?.number;
	return typeof number === "number" && Number.isSafeInteger(number)
		? { number }
		: null;
}
