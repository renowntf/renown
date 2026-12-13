import {
	ApiError,
	type GameServer,
	type ServerStatus,
} from "@amajorai/gamecloud";
import type { PingLimitMember } from "@renown/game-data";
import { bestServerForGroup } from "../matchmaking-ping";
import type { FleetStatus } from "./fleet";

/** A server in one of these states is on its way up. */
export const COMING_UP: ReadonlySet<ServerStatus> = new Set([
	"queued",
	"provisioning",
	"installing",
	"waking",
]);

/** A server in one of these states needs a person. It is left alone. */
export const BROKEN: ReadonlySet<ServerStatus> = new Set([
	"pending_payment",
	"unreachable",
	"suspended",
	"deleting",
	"deleted",
	"error",
]);

/** In these states the game is not running, whatever it reported last. */
export const NOT_SERVING: ReadonlySet<ServerStatus> = new Set([
	"hibernating",
	"hibernated",
	"waking",
]);

/** The usual time from a wake to the first report. Only for the estimate. */
export const WAKE_BUDGET_MS = 150_000;
/**
 * The usual time from Alchemy reporting a woken server as active to the game
 * reporting to Renown: it still has to load a map. Only for the estimate.
 */
export const SETTLE_MS = 90_000;
/**
 * A server on its way up gets this long, from the first time it is seen, to
 * report to Renown. Until then it counts as starting, so no second server is
 * woken for the same players.
 */
export const STARTUP_BUDGET_MS = 600_000;
/**
 * A server that came up and never reported is not woken again for this long.
 * The time doubles with every silent start in a row, up to a day.
 */
export const SILENT_BENCH_MS = 3_600_000;
export const SILENT_BENCH_MAX_MS = 86_400_000;
/**
 * A server is woken only when it goes back to sleep by itself after at most
 * this many empty minutes.
 */
export const MAX_IDLE_MINUTES = 60;
/** A wake Alchemy does not show yet is not sent again for this long. */
export const WAKE_GRACE_MS = 30_000;
/** A server whose wake Alchemy refused is not asked again for this long. */
export const WAKE_RETRY_MS = 60_000;

/** How long one read of a pool is reused. */
export const READ_TTL_MS = 10_000;
/** While a server comes up the queue wants fresher answers. */
export const READ_TTL_MOVING_MS = 4000;
/** A failed read is not repeated for this long, so the queue stays fast. */
export const READ_TTL_FAILED_MS = 15_000;

export type Pool = {
	/**
	 * Servers Alchemy did not answer for, with a short reason. `gone` says
	 * Alchemy answered clearly that the key has no such server.
	 */
	failed: readonly { gone: boolean; id: string; reason: string }[];
	servers: readonly GameServer[];
};

export type PoolRead = {
	at: number;
	pool: Promise<Pool>;
	ttlMs: number;
};

export type Wake = {
	/** When Alchemy first reported the server as active after the wake. */
	activeAt?: number;
	requestedAt: number;
};

export type Seen =
	| { etaSeconds: number | null; is: "coming-up" }
	| { is: "asleep" | "broken" | "going-down" | "up" };

export const OFF: FleetStatus = { etaSeconds: null, state: "off" };

export function secondsUntil(time: number, now: number): number | null {
	return time > now ? Math.ceil((time - now) / 1000) : null;
}

/** The earlier of two estimates; an unknown one loses to a known one. */
export function sooner(a: number | null, b: number | null): number | null {
	if (a === null) {
		return b;
	}
	return b === null ? a : Math.min(a, b);
}

/** Why a read failed, in a few words and without anything secret. */
export function reasonOf(error: unknown): string {
	if (error instanceof ApiError) {
		return `${error.status} ${error.code}`;
	}
	return error instanceof Error ? error.name : "no answer";
}

/** Alchemy said clearly that this key has no such server. */
export function isGone(error: unknown): boolean {
	return (
		error instanceof ApiError && (error.status === 403 || error.status === 404)
	);
}

/** Whether a server goes back to sleep by itself soon enough to be woken. */
export function sleepsAgain(server: GameServer): boolean {
	const idle = server.autoHibernate;
	return idle?.enabled === true && idle.idleMinutes <= MAX_IDLE_MINUTES;
}

/**
 * The sleeping server to wake for these players: of those in a region within
 * every member's own ping limit, the one their slowest member pings lowest.
 * Undefined when none is. Without ping data the first server, as before.
 */
export function pickWake(
	wakeable: readonly GameServer[],
	members: readonly PingLimitMember[]
): GameServer | undefined {
	return bestServerForGroup(members, wakeable);
}

/** Alchemy bills a woken server by the started hour, one at least. */
export const BILLED_HOUR_MS = 3_600_000;
/** A server sits empty at least this long before Renown puts it to sleep. */
export const EMPTY_GRACE_MS = 180_000;
/** An empty server is put to sleep this long before its next paid hour starts. */
export const SLEEP_LEAD_MS = 300_000;
/** The game sends a heartbeat every 30 seconds. */
export const HEARTBEAT_MS = 30_000;
/** A gap this long between two heartbeats means the server slept in between. */
export const NEW_RUN_GAP_MS = 180_000;

/**
 * Whether an empty server should be put to sleep now (alchemy-fleet-idle.ts):
 * it sat empty for a few minutes, and its paid hour ends within
 * SLEEP_LEAD_MS. Earlier in the hour it stays up for the next party, as that
 * costs nothing more. `awakeSince` is about when it was woken.
 */
export function sleepsNow(input: {
	awakeSince: number;
	emptySince: number;
	now: number;
}): boolean {
	const { awakeSince, emptySince, now } = input;
	if (now - emptySince < EMPTY_GRACE_MS) {
		return false;
	}
	const hours = Math.max(1, Math.ceil((now - awakeSince) / BILLED_HOUR_MS));
	const paidUntil = awakeSince + hours * BILLED_HOUR_MS;
	return now >= paidUntil - SLEEP_LEAD_MS;
}
