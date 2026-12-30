// Matchmaking settings, the way TF2's own Matchmaking Settings panel has
// them: each player sets their own ping limit, and the party leader's invite
// mode says how friends get in. The API keeps them per player (GET and PUT
// /api/renown/matchmaking-settings), the queue seats by them and the site
// shows them. This file stands on its own beside regions.ts.

import {
	cleanPing,
	type RegionPingMap,
	SERVER_REGION_IDS,
	type ServerRegionId,
	worstPing,
} from "./regions";

/** The ping limit slider runs from here to PING_LIMIT_MAX, in ms. */
export const PING_LIMIT_MIN = 25;
export const PING_LIMIT_MAX = 350;
/** The limit of a player who did not turn on a custom one. */
export const DEFAULT_PING_LIMIT = 150;
/** The tick marks under the slider. */
export const PING_LIMIT_TICKS: readonly number[] = Array.from(
	{ length: (PING_LIMIT_MAX - PING_LIMIT_MIN) / 25 + 1 },
	(_, index) => PING_LIMIT_MIN + index * 25
);
/**
 * The site saves settings this often at most. The API takes one more in that
 * time: the change that waits when the page goes away.
 */
export const MATCHMAKING_SETTINGS_GAP_MS = 1000;

/**
 * How friends get into the leader's party from the friends list:
 * - `freely`: they join without asking.
 * - `request`: their join is a request the leader accepts or declines.
 * - `invite_only`: only an invite or the invite link gets them in.
 */
export const PARTY_INVITE_MODES = ["freely", "request", "invite_only"] as const;
export type PartyInviteMode = (typeof PARTY_INVITE_MODES)[number];

export const PARTY_INVITE_MODE_LABELS: Readonly<
	Record<PartyInviteMode, string>
> = {
	freely: "Friends can freely join",
	invite_only: "Invite only",
	request: "Friends must request to join",
};

/** What GET /api/renown/matchmaking-settings answers and PUT takes. */
export interface MatchmakingSettings {
	/**
	 * True queues the player again for the same playlist when a run ends,
	 * after a countdown they can cancel (post-match.ts). In a party only the
	 * leader's counts. Off by default.
	 */
	autoQueue: boolean;
	/** True drops every party invite to this player without a word. */
	ignoreInvites: boolean;
	/** The mode of the party this player leads. */
	inviteMode: PartyInviteMode;
	/**
	 * The highest ping in ms this player is seated at, PING_LIMIT_MIN to
	 * PING_LIMIT_MAX. Null: no custom limit, DEFAULT_PING_LIMIT counts.
	 */
	pingLimit: number | null;
}

export const DEFAULT_MATCHMAKING_SETTINGS: MatchmakingSettings = {
	autoQueue: false,
	ignoreInvites: false,
	inviteMode: "freely",
	pingLimit: null,
};

export function isPingLimit(value: unknown): value is number {
	return (
		typeof value === "number" &&
		Number.isInteger(value) &&
		value >= PING_LIMIT_MIN &&
		value <= PING_LIMIT_MAX
	);
}

export function isPartyInviteMode(value: unknown): value is PartyInviteMode {
	return (PARTY_INVITE_MODES as readonly unknown[]).includes(value);
}

/**
 * Settings from a stored row or an answer: each field that is missing or
 * wrong falls back to its default.
 */
export function readMatchmakingSettings(value: unknown): MatchmakingSettings {
	const record =
		typeof value === "object" && value !== null
			? (value as Record<string, unknown>)
			: {};
	return {
		autoQueue: record.autoQueue === true,
		ignoreInvites: record.ignoreInvites === true,
		inviteMode: isPartyInviteMode(record.inviteMode)
			? record.inviteMode
			: DEFAULT_MATCHMAKING_SETTINGS.inviteMode,
		pingLimit: isPingLimit(record.pingLimit) ? record.pingLimit : null,
	};
}

/** The limit that counts: the custom one, or the default when it is off. */
export function effectivePingLimit(limit: number | null | undefined): number {
	return isPingLimit(limit) ? limit : DEFAULT_PING_LIMIT;
}

/** A slider value as a limit: a whole ms within the bounds. */
export function clampPingLimit(value: number): number {
	if (!Number.isFinite(value)) {
		return DEFAULT_PING_LIMIT;
	}
	return Math.min(PING_LIMIT_MAX, Math.max(PING_LIMIT_MIN, Math.round(value)));
}

/** "Ping limit 176", or "Ping limit off" without a custom one. */
export function pingLimitLabel(limit: number | null | undefined): string {
	return isPingLimit(limit) ? `Ping limit ${limit}` : "Ping limit off";
}

/** What the limit rules need to know of one player. */
export interface PingLimitMember {
	/** The player's own limit; null or missing is DEFAULT_PING_LIMIT. */
	pingLimit?: number | null;
	/** The player's latest ping per region; missing: no data. */
	pings?: RegionPingMap | null;
}

/** True when the player pings the region above their own limit. */
export function memberOverLimit(
	member: PingLimitMember,
	region: ServerRegionId
): boolean {
	const ms = cleanPing(member.pings?.[region]);
	return ms !== null && ms > effectivePingLimit(member.pingLimit);
}

/** The regions a player pings at or under a limit, in the site's order. */
export function regionsWithinLimit(
	pings: RegionPingMap | null | undefined,
	limit: number | null | undefined
): ServerRegionId[] {
	return SERVER_REGION_IDS.filter((region) => {
		const ms = cleanPing(pings?.[region]);
		return ms !== null && ms <= effectivePingLimit(limit);
	});
}

/**
 * True when a server in this region suits every member: each member with
 * ping data pings it at or under their own limit. Members without data do
 * not block, and a server that does not say where it runs (null) passes.
 */
export function serverPassesLimits(
	members: readonly PingLimitMember[],
	region: ServerRegionId | null
): boolean {
	return (
		region === null ||
		!members.some((member) => memberOverLimit(member, region))
	);
}

/**
 * The one rule for picking a place to play: of `candidates` (servers,
 * regions, anything `regionOf` places), the first that fits every member's
 * own limit with the lowest worst member ping, or null when none fits. A
 * candidate with no region or no measured ping fits behind every measured
 * one, so input order breaks ties. Filter for room before calling.
 */
export function bestWithinLimits<T>(
	members: readonly PingLimitMember[],
	candidates: readonly T[],
	regionOf: (candidate: T) => ServerRegionId | null
): { candidate: T; worstPing: number | null } | null {
	let best: { candidate: T; worstPing: number | null } | null = null;
	for (const candidate of candidates) {
		const region = regionOf(candidate);
		if (!serverPassesLimits(members, region)) {
			continue;
		}
		const worst = region
			? worstPing(
					members.map((member) => member.pings),
					region
				)
			: null;
		if (
			!best ||
			(worst !== null && (best.worstPing === null || worst < best.worstPing))
		) {
			best = { candidate, worstPing: worst };
		}
	}
	return best;
}

/**
 * Of `regions`, the one that passes every member's limit with the lowest
 * worst member ping, or null when none passes. A region nobody measured
 * passes behind every measured one.
 */
export function bestRegionWithinLimits(
	members: readonly PingLimitMember[],
	regions: readonly ServerRegionId[] = SERVER_REGION_IDS
): { region: ServerRegionId; worstPing: number | null } | null {
	const best = bestWithinLimits(members, regions, (region) => region);
	return best && { region: best.candidate, worstPing: best.worstPing };
}

/** A member as the "who blocks" line names them. */
export interface NamedPingLimitMember extends PingLimitMember {
	displayName: string;
	/** True for the player who reads the line: named "you". */
	you?: boolean;
}

export interface PingLimitBlock<M extends NamedPingLimitMember> {
	/**
	 * The members to ask: those over their limit in the regions that the
	 * fewest members block, in party order.
	 */
	blockers: readonly M[];
	/** "No region is inside everyone's ping limit: Example Heavy 350, you 80" */
	reason: string;
}

/**
 * Why no server can suit the whole party, or null when some region passes
 * every member's limit (or nobody has ping data, which passes everything).
 */
export function pingLimitBlock<M extends NamedPingLimitMember>(
	members: readonly M[]
): PingLimitBlock<M> | null {
	if (bestRegionWithinLimits(members)) {
		return null;
	}
	const overIn = SERVER_REGION_IDS.map((region) =>
		members.filter((member) => memberOverLimit(member, region))
	);
	const fewest = Math.min(...overIn.map((over) => over.length));
	const asked = new Set(overIn.filter((over) => over.length === fewest).flat());
	const blockers = members.filter((member) => asked.has(member));
	const names = blockers
		.map(
			(member) =>
				`${member.you ? "you" : member.displayName} ${effectivePingLimit(member.pingLimit)}`
		)
		.join(", ");
	return {
		blockers,
		reason: `No region is inside everyone's ping limit: ${names}`,
	};
}
