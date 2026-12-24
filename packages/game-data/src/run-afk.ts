// AFK time in a run: how long a merc was away while a wave was being fought.
// The game server counts it from the merc's last input (breaks, time dead and
// the first seconds after joining are not in it) and decides what it means: a
// wave does not count for a merc who was AFK for more than its share of the
// fight, and neither does a run (`renown_afk_share` in the plugin,
// renown/wave_afk.inc). The API and the site only keep and show it.
//
// A run from before this carries none, and says nothing: never "0".
//
// This file stands on its own, like timer.ts.

/** Most waves a report can list AFK time for, as `wavesCompleted`. */
export const RUN_AFK_MAX_WAVES = 128;

/** One wave a merc was AFK in. */
export interface RunAfkWave {
	/** False when the wave does not count for the merc. */
	counts: boolean;
	/** Seconds the wave was fought while the merc was in it. */
	of: number;
	/** Seconds of those the merc was AFK. */
	seconds: number;
	wave: number;
}

/** A merc's AFK time in one run. */
export interface RunAfk {
	/** False when the run does not count for the merc. */
	counts: boolean;
	/** Seconds the run was fought while the merc was in it. */
	of: number;
	/** Seconds of those the merc was AFK. */
	seconds: number;
	/** Only the waves with AFK time, in order. */
	waves: readonly RunAfkWave[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

function whole(value: unknown): number {
	return typeof value === "number" && Number.isFinite(value)
		? Math.max(0, Math.round(value))
		: 0;
}

/** The AFK time of one part of a run, or null when there was none. */
function partOf(
	value: unknown
): { counts: boolean; of: number; seconds: number } | null {
	if (!isRecord(value)) {
		return null;
	}
	const seconds = whole(value.seconds);
	const of = whole(value.of);
	return seconds > 0 && of > 0
		? { counts: value.counts !== false, of, seconds: Math.min(seconds, of) }
		: null;
}

/** AFK time as stored or sent. Null for none, and for a run from before it. */
export function runAfkOf(value: unknown): RunAfk | null {
	const run = partOf(value);
	if (!(run && isRecord(value))) {
		return null;
	}
	const listed = Array.isArray(value.waves) ? value.waves : [];
	const waves = listed.slice(0, RUN_AFK_MAX_WAVES).flatMap((entry) => {
		const part = partOf(entry);
		const wave = isRecord(entry) ? whole(entry.wave) : 0;
		return part && wave > 0 ? [{ ...part, wave }] : [];
	});
	return { ...run, waves };
}

const MINUTE = 60;

function roughTime(seconds: number): string {
	return seconds < MINUTE
		? `${Math.round(seconds)} s`
		: `${Math.round(seconds / MINUTE)} min`;
}

/** "4 min of 11 min", for a run or for one of its waves. */
export function afkTimeText(afk: { of: number; seconds: number }): string {
	return `${roughTime(afk.seconds)} of ${roughTime(afk.of)}`;
}

/**
 * What the AFK time cost the merc: "does not count for them" for the run,
 * "wave 3 does not count for them" for its waves. Null when it cost nothing.
 */
function costText(afk: RunAfk, who: "them" | "you"): string | null {
	if (!afk.counts) {
		return `does not count for ${who}`;
	}
	const lost = afk.waves
		.filter((wave) => !wave.counts)
		.map((wave) => wave.wave);
	if (lost.length === 0) {
		return null;
	}
	return lost.length === 1
		? `wave ${lost[0]} does not count for ${who}`
		: `waves ${lost.join(", ")} do not count for ${who}`;
}

/** "AFK 4 min of 11 min, wave 3 does not count for them". */
export function runAfkText(afk: RunAfk, who: "them" | "you" = "them"): string {
	const cost = costText(afk, who);
	return `AFK ${afkTimeText(afk)}${cost ? `, ${cost}` : ""}`;
}
