// The surge plan: which surges a UTC day holds (seeded per day, so the API,
// the site and the game servers agree with no extra calls), the timeline with
// the API's overrides, the active and next surges, and the API's answer and
// how the site reads it back. The kinds, numbers and admin settings are in
// surges.ts. This file imports only lib/ helpers and surges.ts, so the server
// and the site use the same copy.

import { isRecord } from "./lib/numbers";
import { seededRandom } from "./lib/seeded";
import {
	DEFAULT_SURGE_CONFIG,
	SURGE_GAP_MINUTES,
	SURGE_LABELS,
	SURGE_QUIET_SHARE,
	SURGE_QUIET_WEIGHT,
	type Surge,
	type SurgeConfig,
	type SurgeKind,
	type SurgeOverrides,
	type SurgesAnswer,
} from "./surges";

const MINUTE = 60_000;
const DAY = 86_400_000;
/** Events start at least this far inside their UTC day, so the gap holds
 *  across midnight. */
const DAY_EDGE_MINUTES = SURGE_GAP_MINUTES / 2;
const SLOT_MINUTES = 5;

/** The start of the UTC day of `date`. */
export function surgeDayStart(date: Date | string): Date {
	const at = typeof date === "string" ? new Date(date) : date;
	return new Date(
		Date.UTC(at.getUTCFullYear(), at.getUTCMonth(), at.getUTCDate())
	);
}

function dayKey(dayStart: Date): string {
	return dayStart.toISOString().slice(0, 10).replace(/-/g, "");
}

/** The weight table of a UTC day. */
export function surgeHourWeights(
	dayStart: Date,
	config: SurgeConfig = DEFAULT_SURGE_CONFIG
): number[] {
	const weekday = dayStart.getUTCDay();
	return weekday === 0 || weekday === 6
		? config.weekendWeights
		: config.weekdayWeights;
}

/** Whether a moment falls in a quiet hour of its day. */
export function isSurgeQuietHour(
	at: Date,
	config: SurgeConfig = DEFAULT_SURGE_CONFIG
): boolean {
	const table = surgeHourWeights(surgeDayStart(at), config);
	return (table[at.getUTCHours()] ?? 0) >= SURGE_QUIET_WEIGHT;
}

interface Span {
	end: number;
	start: number;
}

/** Whether a span keeps the gap from every placed span. */
function keepsGap(span: Span, placed: readonly Span[]): boolean {
	const gap = SURGE_GAP_MINUTES * MINUTE;
	return placed.every(
		(other) => span.start >= other.end + gap || span.end + gap <= other.start
	);
}

function pickHour(
	table: readonly number[],
	quietOnly: boolean,
	random: () => number
): number | null {
	const usable = table.map((weight) =>
		quietOnly && weight < SURGE_QUIET_WEIGHT ? 0 : Math.max(0, weight)
	);
	const total = usable.reduce((sum, weight) => sum + weight, 0);
	if (total <= 0) return null;
	let roll = random() * total;
	for (let hour = 0; hour < 24; hour++) {
		roll -= usable[hour] ?? 0;
		if (roll < 0) return hour;
	}
	return 23;
}

/** One start for an event of `minutes`, or null when nothing fits. */
function placeOne(
	dayStart: number,
	minutes: number,
	table: readonly number[],
	quietOnly: boolean,
	placed: readonly Span[],
	random: () => number
): Span | null {
	const first = dayStart + DAY_EDGE_MINUTES * MINUTE;
	const last = dayStart + DAY - DAY_EDGE_MINUTES * MINUTE - minutes * MINUTE;
	const fits = (start: number) => {
		const span = { end: start + minutes * MINUTE, start };
		const hour = Math.floor((start - dayStart) / (60 * MINUTE));
		const quiet = (table[hour] ?? 0) >= SURGE_QUIET_WEIGHT;
		return start >= first &&
			start <= last &&
			(!quietOnly || quiet) &&
			keepsGap(span, placed)
			? span
			: null;
	};
	for (let attempt = 0; attempt < 200; attempt++) {
		const hour = pickHour(table, quietOnly, random);
		if (hour === null) break;
		const slot = Math.floor(random() * (60 / SLOT_MINUTES));
		const span = fits(
			dayStart + hour * 60 * MINUTE + slot * SLOT_MINUTES * MINUTE
		);
		if (span) return span;
	}
	// Crowded: the first slot that fits, from a seeded place in the day.
	const slots = Math.floor(DAY / (SLOT_MINUTES * MINUTE));
	const offset = Math.floor(random() * slots);
	for (let step = 0; step < slots; step++) {
		const span = fits(
			dayStart + ((offset + step) % slots) * SLOT_MINUTES * MINUTE
		);
		if (span) return span;
	}
	return null;
}

const ID_PREFIX: Record<SurgeKind, string> = {
	double_xp: "dxp",
	overcharge: "ocs",
};

/** A surge id: `dxp-20261130-3`, `ocs-...`, `flash-...` or `admin-...`. */
export const SURGE_ID_PATTERN = /^(?:dxp|ocs|flash|admin)-[0-9]{8}-[0-9]{1,4}$/;

/**
 * The day's planned events, soonest first: Storms are placed first (they
 * are longer), then Rushes; the first ones of each kind only in quiet hours.
 */
export function surgesForDay(
	dateUtc: Date | string,
	config: SurgeConfig = DEFAULT_SURGE_CONFIG
): Surge[] {
	const day = surgeDayStart(dateUtc);
	const key = dayKey(day);
	const random = seededRandom(`renown-surges:${key}`);
	const table = surgeHourWeights(day, config);
	const placed: (Span & { kind: SurgeKind })[] = [];
	for (const kind of ["overcharge", "double_xp"] as const) {
		const settings = config[kind];
		if (!settings.enabled) continue;
		const quietMin = Math.ceil(settings.perDay * SURGE_QUIET_SHARE[kind]);
		for (let index = 0; index < settings.perDay; index++) {
			const quiet = index < quietMin;
			const span =
				placeOne(
					day.getTime(),
					settings.minutes,
					table,
					quiet,
					placed,
					random
				) ??
				(quiet
					? placeOne(
							day.getTime(),
							settings.minutes,
							table,
							false,
							placed,
							random
						)
					: null);
			if (span) placed.push({ ...span, kind });
		}
	}
	placed.sort((left, right) => left.start - right.start);
	const counts: Record<SurgeKind, number> = { double_xp: 0, overcharge: 0 };
	return placed.map((span) => {
		counts[span.kind] += 1;
		return {
			endsAt: new Date(span.end).toISOString(),
			flash: false,
			id: `${ID_PREFIX[span.kind]}-${key}-${counts[span.kind]}`,
			kind: span.kind,
			startsAt: new Date(span.start).toISOString(),
		};
	});
}

function spanOf(surge: Surge): Span {
	return { end: Date.parse(surge.endsAt), start: Date.parse(surge.startsAt) };
}

const NO_OVERRIDES: SurgeOverrides = { cancelled: [], extra: [] };

/**
 * Every event that touches [from, to], soonest first: the planned ones of
 * each day, the extra ones, less the cancelled ones. A planned event too
 * close to an extra one gives way to it.
 */
export function surgeTimeline(
	from: Date,
	to: Date,
	config: SurgeConfig = DEFAULT_SURGE_CONFIG,
	overrides: SurgeOverrides = NO_OVERRIDES
): Surge[] {
	const cancelled = new Set(overrides.cancelled);
	const extra = overrides.extra.filter((surge) => !cancelled.has(surge.id));
	const extraSpans = extra.map(spanOf);
	const planned: Surge[] = [];
	for (
		let day = surgeDayStart(from).getTime() - DAY;
		day <= to.getTime();
		day += DAY
	) {
		for (const surge of surgesForDay(new Date(day), config)) {
			if (!cancelled.has(surge.id) && keepsGap(spanOf(surge), extraSpans))
				planned.push(surge);
		}
	}
	return [...planned, ...extra]
		.filter(
			(surge) =>
				Date.parse(surge.endsAt) > from.getTime() &&
				Date.parse(surge.startsAt) <= to.getTime()
		)
		.sort(
			(left, right) => Date.parse(left.startsAt) - Date.parse(right.startsAt)
		);
}

/** The event on at `now`, or null. */
export function activeSurge(
	now: Date,
	config: SurgeConfig = DEFAULT_SURGE_CONFIG,
	overrides: SurgeOverrides = NO_OVERRIDES
): Surge | null {
	const at = now.getTime();
	return (
		surgeTimeline(now, now, config, overrides).find(
			(surge) =>
				Date.parse(surge.startsAt) <= at && at < Date.parse(surge.endsAt)
		) ?? null
	);
}

/** The next `n` events that have not started yet, soonest first. */
export function nextSurges(
	now: Date,
	n: number,
	config: SurgeConfig = DEFAULT_SURGE_CONFIG,
	overrides: SurgeOverrides = NO_OVERRIDES
): Surge[] {
	const at = now.getTime();
	const found: Surge[] = [];
	// Two days at a time, so a day with every event turned off still ends.
	for (let ahead = 0; ahead < 8 && found.length < n; ahead += 2) {
		const from = new Date(at + ahead * DAY);
		const to = new Date(at + (ahead + 2) * DAY);
		for (const surge of surgeTimeline(from, to, config, overrides)) {
			const start = Date.parse(surge.startsAt);
			if (
				start > at &&
				start >= from.getTime() &&
				start < to.getTime() &&
				found.length < n
			) {
				found.push(surge);
			}
		}
	}
	return found;
}

/** `GET /api/renown/surges`: what is on, and what starts in the next 24 h. */
export function surgesAnswer(
	now: Date,
	config: SurgeConfig = DEFAULT_SURGE_CONFIG,
	overrides: SurgeOverrides = NO_OVERRIDES
): SurgesAnswer {
	const at = now.getTime();
	const timeline = surgeTimeline(now, new Date(at + DAY), config, overrides);
	return {
		active:
			timeline.find(
				(surge) =>
					Date.parse(surge.startsAt) <= at && at < Date.parse(surge.endsAt)
			) ?? null,
		now: now.toISOString(),
		upcoming: timeline.filter((surge) => Date.parse(surge.startsAt) > at),
	};
}

/** Why a new event cannot go in (too close to another), or null. */
export function surgeClashProblem(
	candidate: Surge,
	timeline: readonly Surge[]
): string | null {
	const span = spanOf(candidate);
	const clash = timeline.find(
		(surge) => surge.id !== candidate.id && !keepsGap(span, [spanOf(surge)])
	);
	if (!clash) return null;
	const at = new Date(clash.startsAt).toISOString().slice(11, 16);
	return `Too close to the ${SURGE_LABELS[clash.kind]} at ${at} UTC (${SURGE_GAP_MINUTES} minutes apart at least)`;
}

/** Finds an event by id, planned or extra, around `near`; null if none. */
export function findSurge(
	id: string,
	near: Date,
	config: SurgeConfig = DEFAULT_SURGE_CONFIG,
	overrides: SurgeOverrides = NO_OVERRIDES
): Surge | null {
	if (!SURGE_ID_PATTERN.test(id)) return null;
	const at = near.getTime();
	return (
		surgeTimeline(
			new Date(at - DAY),
			new Date(at + DAY),
			config,
			overrides
		).find((surge) => surge.id === id) ?? null
	);
}

/** The id of the `n`th extra event of a day: `flash-20261130-1`. */
export function extraSurgeId(
	source: "flash" | "admin",
	day: Date,
	n: number
): string {
	return `${source}-${dayKey(surgeDayStart(day))}-${n}`;
}

function parseSurge(value: unknown): Surge | null {
	if (!isRecord(value)) return null;
	const { endsAt, flash, id, kind, startsAt } = value;
	if (
		typeof id !== "string" ||
		(kind !== "double_xp" && kind !== "overcharge") ||
		typeof startsAt !== "string" ||
		typeof endsAt !== "string" ||
		Number.isNaN(Date.parse(startsAt)) ||
		Number.isNaN(Date.parse(endsAt))
	) {
		return null;
	}
	return { endsAt, flash: flash === true, id, kind, startsAt };
}

/** Reads `GET /api/renown/surges`; null when it is not that shape. */
export function parseSurgesAnswer(value: unknown): SurgesAnswer | null {
	if (
		!isRecord(value) ||
		typeof value.now !== "string" ||
		!Array.isArray(value.upcoming)
	) {
		return null;
	}
	const active =
		value.active === null || value.active === undefined
			? null
			: parseSurge(value.active);
	return {
		active,
		now: value.now,
		upcoming: value.upcoming
			.map(parseSurge)
			.filter((surge): surge is Surge => surge !== null),
	};
}
