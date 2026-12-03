// Run history rules: a run's outcome, and the mission clear built from its
// wave records (run-history.ts). Pure, so the API and the tests share them.
// Keep this file the same in both worktrees.

import type { TfClassId } from "./live-match";
import type {
	ClearMerc,
	MissionClear,
	RunOutcome,
	WaveMerc,
	WaveRecord,
} from "./run-history";
import { runRecordId } from "./run-history";

/** Wave records in play order: by wave, then attempt. */
export function inPlayOrder(waves: readonly WaveRecord[]): WaveRecord[] {
	return [...waves].sort((a, b) => a.wave - b.wave || a.attempt - b.attempt);
}

/** The won final wave of a run, or null when the mission was not won. */
export function finalWin(waves: readonly WaveRecord[]): WaveRecord | null {
	return (
		inPlayOrder(waves)
			.filter((wave) => wave.finalWave && wave.result === "won")
			.at(-1) ?? null
	);
}

/**
 * How a run stands: cleared when its final wave was won; lost when the last
 * attempt was lost and not retried (an Expedition has no retry) or the run
 * ended mid-wave; otherwise still in progress.
 */
export function runOutcome(waves: readonly WaveRecord[]): RunOutcome {
	if (finalWin(waves)) {
		return "cleared";
	}
	const ordered = [...waves].sort(
		(a, b) => a.endedAt.localeCompare(b.endedAt) || a.attempt - b.attempt
	);
	const last = ordered.at(-1);
	if (!last) {
		return "in progress";
	}
	if (last.result === "abandoned") {
		return "lost";
	}
	return last.result === "lost" ? "lost" : "in progress";
}

/** Every class a merc played across the given records, most seconds first. */
export function classesPlayed(appearances: readonly WaveMerc[]): TfClassId[] {
	const seconds = new Map<TfClassId, number>();
	for (const merc of appearances) {
		for (const entry of merc.classes) {
			seconds.set(
				entry.classId,
				(seconds.get(entry.classId) ?? 0) + entry.seconds
			);
		}
		if (merc.endClass && !seconds.has(merc.endClass)) {
			seconds.set(merc.endClass, 0);
		}
	}
	return [...seconds.entries()]
		.sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
		.map(([classId]) => classId);
}

/** Each merc's appearances in a run, in play order, keyed by merc id. */
function appearancesById(
	waves: readonly WaveRecord[]
): Map<string, { merc: WaveMerc; wave: number }[]> {
	const byId = new Map<string, { merc: WaveMerc; wave: number }[]>();
	for (const record of inPlayOrder(waves)) {
		for (const merc of record.squad) {
			const list = byId.get(merc.id) ?? [];
			list.push({ merc, wave: record.wave });
			byId.set(merc.id, list);
		}
	}
	return byId;
}

function clearMerc(
	latest: WaveMerc,
	appearances: readonly { merc: WaveMerc; wave: number }[],
	firstClear: boolean
): ClearMerc {
	return {
		classes: classesPlayed(appearances.map((entry) => entry.merc)),
		endClass: latest.endClass,
		firstClear,
		id: latest.id,
		kind: latest.kind,
		name: latest.name,
		steamId: latest.steamId,
		tokens: latest.tokens,
		upgrades: latest.upgrades,
		waves: [...new Set(appearances.map((entry) => entry.wave))].sort(
			(a, b) => a - b
		),
	};
}

/** The Steam IDs a clear can be a first clear for: players at the win. */
export function clearFirstCandidates(final: WaveRecord): string[] {
	return final.squad
		.filter((merc) => !merc.left && merc.kind === "player" && merc.steamId)
		.map((merc) => merc.steamId as string);
}

export interface ClearFirsts {
	/** Steam IDs for whom this is their first clear of the mission. */
	mercs: ReadonlySet<string>;
	/** The server's first clear of the mission ever. */
	server: boolean;
}

/**
 * The mission clear of a run, from all its wave records, or null when its
 * final wave was not won. The squad is who was on RED at the win, with the
 * class, tokens and upgrades they had then; "also played" is everyone else
 * who played a wave of the run, as they were when they last played.
 */
export function buildMissionClear(
	waves: readonly WaveRecord[],
	firsts: ClearFirsts
): MissionClear | null {
	const final = finalWin(waves);
	if (!final) {
		return null;
	}
	const ordered = inPlayOrder(waves);
	const appearances = appearancesById(ordered);
	const squad = final.squad
		.filter((merc) => !merc.left)
		.map((merc) =>
			clearMerc(
				merc,
				appearances.get(merc.id) ?? [],
				merc.kind === "player" &&
					merc.steamId !== null &&
					firsts.mercs.has(merc.steamId)
			)
		);
	const atWin = new Set(squad.map((merc) => merc.id));
	const alsoPlayed: ClearMerc[] = [];
	for (const [id, list] of appearances) {
		const latest = list.at(-1)?.merc;
		if (latest && !atWin.has(id)) {
			alsoPlayed.push(clearMerc(latest, list, false));
		}
	}
	const startedAt = ordered.reduce(
		(earliest, wave) => (wave.startedAt < earliest ? wave.startedAt : earliest),
		final.startedAt
	);
	const seconds = Math.round(
		(Date.parse(final.endedAt) - Date.parse(startedAt)) / 1000
	);
	return {
		alsoPlayed,
		attemptsLost: ordered.filter((wave) => wave.result !== "won").length,
		clearedAt: final.endedAt,
		durationSeconds: Number.isFinite(seconds) && seconds > 0 ? seconds : 0,
		id: runRecordId(final.serverId, final.runId),
		map: final.map,
		missionId: final.missionId,
		mode: final.mode,
		runId: final.runId,
		seasonNumber: final.seasonNumber,
		serverFirst: firsts.server,
		serverId: final.serverId,
		squad,
		waveIds: ordered.map((wave) => wave.id),
	};
}
