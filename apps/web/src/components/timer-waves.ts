// Wave splits and wave records as the Records screens show them. A run's
// splits are cumulative; each wave's own time (its segment) is its split
// less the one before. Waves are numbered as in the mission, so a Blitz run
// that starts at wave 5 has its first segment on wave 5. The wave records
// come from GET /api/renown/timer/wave-records (timer-wave-records.ts on
// the API): the fastest each wave was cleared in, across every stored run.

import type {
	TimerCategory,
	TimerTrack,
	TimerWaveRecord,
	TimerWaveRecords,
} from "@renown/game-data";
import { TIMER_ALL_TIME, waveSegments } from "@renown/game-data";

import { filledText, isRecord, parsedList } from "@/lib/api-read";
import { parseTimerSquad, timerCategoryOf, timerTrackOf } from "./timer-parse";

function whole(value: unknown): number | null {
	return typeof value === "number" && Number.isFinite(value)
		? Math.max(0, Math.round(value))
		: null;
}

function parseWaveRecord(value: unknown): TimerWaveRecord | null {
	if (!isRecord(value)) {
		return null;
	}
	const runId = filledText(value.runId);
	const segmentMs = whole(value.segmentMs);
	const wave = whole(value.wave);
	const finishedAt = filledText(value.finishedAt);
	if (!(runId && segmentMs && wave && finishedAt)) {
		return null;
	}
	return {
		finishedAt: Number.isFinite(Date.parse(finishedAt))
			? finishedAt
			: new Date(0).toISOString(),
		runId,
		segmentMs,
		squad: parseTimerSquad(value.squad),
		wave,
	};
}

export function parseWaveRecords(value: unknown): TimerWaveRecords | null {
	if (!(isRecord(value) && Array.isArray(value.waves))) {
		return null;
	}
	const waves = parsedList(value.waves, parseWaveRecord).sort(
		(a, b) => a.wave - b.wave
	);
	const sum = whole(value.sumOfBestMs);
	return {
		category: timerCategoryOf(value.category),
		missionId: filledText(value.missionId) ?? "",
		period: filledText(value.period) ?? TIMER_ALL_TIME,
		runs: whole(value.runs) ?? 0,
		// No wave, no sum: a board with no runs shows nothing, not a zero.
		sumOfBestMs: waves.length > 0 && sum ? sum : null,
		track: timerTrackOf(value.track),
		waves,
	};
}

/** The wave records read of one board, under /api/renown/timer. */
export function waveRecordsPath(
	missionId: string,
	track: TimerTrack,
	category: TimerCategory,
	period: string
): string {
	const query = new URLSearchParams({ category, missionId, period, track });
	return `/wave-records?${query}`;
}

export interface MarkedSegment {
	/** This segment less the wave record; null with no record for the wave. */
	gapMs: number | null;
	/** This run holds the wave record. */
	isRecord: boolean;
	recordMs: number | null;
	segmentMs: number;
	wave: number;
}

/** Each wave of a run, with the wave record next to it. */
export function markSegments(
	run: { runId: string; splitsMs: readonly number[]; startWave?: number },
	records: readonly TimerWaveRecord[] | null | undefined
): MarkedSegment[] {
	const byWave = new Map((records ?? []).map((entry) => [entry.wave, entry]));
	const start = Math.max(1, run.startWave ?? 1);
	return waveSegments(run.splitsMs).map((segmentMs, index) => {
		const wave = start + index;
		const record = byWave.get(wave);
		return {
			gapMs: record ? segmentMs - record.segmentMs : null,
			isRecord: record?.runId === run.runId,
			recordMs: record?.segmentMs ?? null,
			segmentMs,
			wave,
		};
	});
}

/** Every wave number the runs played, in order: the columns of a table. */
export function wavesOf(
	runs: readonly { splitsMs: readonly number[]; startWave?: number }[]
): number[] {
	const waves = new Set<number>();
	for (const run of runs) {
		const start = Math.max(1, run.startWave ?? 1);
		run.splitsMs.forEach((_, index) => {
			waves.add(start + index);
		});
	}
	return [...waves].sort((a, b) => a - b);
}
