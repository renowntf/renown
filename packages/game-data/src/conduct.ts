// Queue conduct: what happens to a merc who lets their team down. Modelled on
// the leaver systems of other team games (Overwatch's escalating queue
// suspensions, Counter-Strike 2's cooldown levels, Dota 2's abandon timer),
// kept lighter because Renown is co-op:
//
// - A crash is not an offence. A merc who drops mid-run keeps their seat for
//   RECONNECT_GRACE_SECONDS (short-handed.ts) and the website offers Rejoin.
// - Three things count: leaving a run mid-way (the grace ran out), not
//   joining a match the queue held a slot for (no-show), and leaving the queue
//   once a match was ready (declined, like failing to accept a match).
// - Nothing counts when nobody else was let down: a run left with no other
//   merc on the server, or a match missed or left with no other merc on its
//   server and no party waiting on it. Leaving the queue within
//   DECLINE_GRACE_MS of the match being found is a slip, not a decline.
//   Admins never get offences or cooldowns.
// - The first offence in 24 hours is a warning. Each one after it closes the
//   queue for longer, from that offence on. Offences age out after 24 hours.
// - A party cannot queue while one of its mercs is in a cooldown.
//
// This file stands on its own, so the portal and the API can each use it
// without the rest of the game data.

/** What a merc did. "afk": the game server moved them to spectator mid-run. */
export type ConductOffence = "left" | "afk" | "no_show" | "declined";

/**
 * Whether the queue counts offences and hands out cooldowns when Admin has
 * not said (tunable party.queuePenalties). Off while matchmaking is mended
 * (#84): a merc stuck in a broken match must not pay for it.
 */
export const QUEUE_PENALTIES_DEFAULT = false;

/** Offences count for this long. */
export const CONDUCT_WINDOW_MS = 86_400_000;

/** Leaving the queue this soon after the match was found costs nothing. */
export const DECLINE_GRACE_MS = 10_000;

/**
 * Minutes the queue stays closed after the nth offence of the window, from
 * the first. The last step repeats for every offence beyond it.
 */
export const CONDUCT_LADDER_MINUTES = [0, 5, 15, 60, 240] as const;

/** One offence as the API keeps it, with its time in ms. */
export interface ConductRecord {
	at: number;
	kind: ConductOffence;
}

/** A merc's standing with the queue, as the portal shows it. */
export interface QueueConduct {
	/** Until when the queue is closed to the merc, ISO time; null when open. */
	cooldownUntil: string | null;
	/**
	 * Set while leaving or missing a match counts for this merc: penalties are
	 * on (QUEUE_PENALTIES_DEFAULT) and the merc is no admin.
	 */
	counts?: boolean;
	/** What the merc is told: the cooldown, or the warning. Null when clean. */
	line: string | null;
	/** Minutes the next offence would close the queue for. */
	nextCooldownMinutes: number;
	/** Offences of the last 24 hours. */
	offences: number;
}

/** Minutes the queue closes for after this many offences in the window. */
export function conductLadderMinutes(offences: number): number {
	const count = Math.trunc(offences);
	if (count <= 0) {
		return 0;
	}
	const last = CONDUCT_LADDER_MINUTES.length - 1;
	return CONDUCT_LADDER_MINUTES[Math.min(count - 1, last)] ?? 0;
}

/** The offences still in the window at `now`, oldest first. */
export function recentOffences(
	records: readonly ConductRecord[],
	now: number
): ConductRecord[] {
	return records
		.filter((record) => record.at <= now && now - record.at < CONDUCT_WINDOW_MS)
		.sort((a, b) => a.at - b.at);
}

/**
 * Until when the queue is closed (ms), or null when it is open. The cooldown
 * of each offence runs from that offence; the latest end wins.
 */
export function conductCooldownUntil(
	records: readonly ConductRecord[],
	now: number
): number | null {
	const recent = recentOffences(records, now);
	let until = 0;
	recent.forEach((record, index) => {
		const minutes = conductLadderMinutes(index + 1);
		until = Math.max(until, record.at + minutes * 60_000);
	});
	return until > now ? until : null;
}

const PHRASES: Record<ConductOffence, (count: number) => string> = {
	afk: (count) =>
		count === 1 ? "went AFK in a run" : `went AFK in ${count} runs`,
	declined: (count) =>
		count === 1
			? "left the queue after a match was found"
			: `left the queue after ${count} found matches`,
	left: (count) =>
		count === 1 ? "left a run mid-way" : `left ${count} runs mid-way`,
	no_show: (count) =>
		count === 1 ? "missed a match" : `missed ${count} matches`,
};

/** "left 2 runs mid-way and missed a match": the offences, most first. */
function offenceSummary(recent: readonly ConductRecord[]): string {
	const counts = new Map<ConductOffence, number>();
	for (const record of recent) {
		counts.set(record.kind, (counts.get(record.kind) ?? 0) + 1);
	}
	const parts = [...counts.entries()]
		.sort((a, b) => b[1] - a[1])
		.map(([kind, count]) => PHRASES[kind](count));
	if (parts.length <= 1) {
		return parts[0] ?? "";
	}
	return `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}`;
}

/** The time left as the portal says it: "4 min", "1 h 20 min". */
export function cooldownWait(until: number, now: number): string {
	const minutes = Math.max(1, Math.ceil((until - now) / 60_000));
	if (minutes < 60) {
		return `${minutes} min`;
	}
	const hours = Math.floor(minutes / 60);
	const rest = minutes % 60;
	return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`;
}

/** A merc's standing from their offences. */
export function queueConduct(
	records: readonly ConductRecord[],
	now: number
): QueueConduct {
	const recent = recentOffences(records, now);
	const until = conductCooldownUntil(records, now);
	const next = conductLadderMinutes(recent.length + 1);
	let line: string | null = null;
	if (until !== null) {
		line = `You ${offenceSummary(recent)} in the last 24 hours. The queue opens again in ${cooldownWait(until, now)}.`;
	} else if (recent.length > 0) {
		line = `You ${offenceSummary(recent)} in the last 24 hours. Next time the queue closes for ${next} min.`;
	}
	return {
		cooldownUntil: until === null ? null : new Date(until).toISOString(),
		line,
		nextCooldownMinutes: next,
		offences: recent.length,
	};
}

/**
 * A standing as the API sent it, or null when it is none: a missing field, an
 * older API, or a clean record while nothing counts. Bad parts fall back to
 * "no cooldown" and "nothing counts".
 */
export function parseQueueConduct(value: unknown): QueueConduct | null {
	if (typeof value !== "object" || value === null) {
		return null;
	}
	const record = value as Record<string, unknown>;
	const line =
		typeof record.line === "string" && record.line.length > 0
			? record.line
			: null;
	const until =
		typeof record.cooldownUntil === "string" &&
		Number.isFinite(Date.parse(record.cooldownUntil))
			? record.cooldownUntil
			: null;
	const whole = (field: unknown): number =>
		typeof field === "number" && Number.isFinite(field)
			? Math.max(0, Math.trunc(field))
			: 0;
	const counts = record.counts === true;
	if (!(line || until || counts)) {
		return null;
	}
	return {
		cooldownUntil: until,
		...(counts ? { counts } : {}),
		line,
		nextCooldownMinutes: whole(record.nextCooldownMinutes),
		offences: whole(record.offences),
	};
}

/**
 * What a merc, or a party with a merc in a cooldown, is told when they try
 * to queue. `who` names the party member; null for the merc themselves.
 */
export function conductRefusalLine(
	until: number,
	now: number,
	who: string | null = null
): string {
	const wait = cooldownWait(until, now);
	return who
		? `${who} is in a queue cooldown for leaving or missing matches. The party can queue again in ${wait}.`
		: `You are in a queue cooldown for leaving or missing matches. The queue opens again in ${wait}.`;
}
