// Class clears. Clearing a wave or a whole mission pays once more for each
// class it is cleared as, so the same mission is worth replaying as each of
// the nine classes:
//
// - a wave of a mission, the first time a merc clears it as a class:
//   CLASS_WAVE_CLEAR_XP;
// - the whole mission, the first time a merc completes it as a class (the
//   class they finished the last wave on): CLASS_MISSION_CLEAR_XP_PER_WAVE
//   for each wave, between the floor and the ceiling;
// - all nine classes on one mission: CLASS_ROSTER_XP, once.
//
// Each pays once per merc for good, not per round (rotation clears pay per
// round on top). Only fixed missions count: the playlists whose runs end
// (mode "rift": Missions, Blitz, Elite Ops, Invasion), on a mission the
// catalogs know. An endless run (Expeditions, Raid, Escort, Gauntlet) has no
// mission to clear and its waves never run out, so it pays nothing here.
//
// The game server reports the class each wave was cleared as (`waveClasses`
// beside `wavesCompleted` in the run report); the API strikes the clears
// (class-clear-store.ts) and pays them like contract XP, one payout a sync.

import { CLASS_MASTERY, type MasteryClassId } from "./class-mastery";
import { TF_CLASS_IDS, type TfClassId } from "./live-match";
import { findMissionWaves } from "./maps";
import { MVM_MISSIONS } from "./mvm-missions";
import { missionKey } from "./party";
import { PLAYLISTS } from "./playlists";
import { WORKSHOP_MISSIONS } from "./workshop";

/** XP for the first clear of a wave as a class. */
export const CLASS_WAVE_CLEAR_XP = 15;
/** XP per wave of the mission for its first completion as a class. */
export const CLASS_MISSION_CLEAR_XP_PER_WAVE = 30;
/** The least a mission class clear pays. */
export const CLASS_MISSION_CLEAR_XP_MIN = 100;
/** The most a mission class clear pays, whatever the mission's length. */
export const CLASS_MISSION_CLEAR_XP_MAX = 300;
/** XP for completing one mission as every class. */
export const CLASS_ROSTER_XP = 500;

/** The payout kind in a sync answer's `contractXp`, for the game's chat. */
export const CLASS_CLEAR_KIND = "class";

/** What a class clear is of. */
export type ClassClearKind = "mission" | "roster" | "wave";

export interface ClassClear {
	/** The merc's clear's key: steamId:mission:class, :w<wave>:class or :roster. */
	key: string;
	kind: ClassClearKind;
	/** The class it was cleared as; null for the roster bonus. */
	classId: TfClassId | null;
	/** The mission's key (missionKey of its population file). */
	missionId: string;
	/** The wave, for a wave clear. */
	wave: number | null;
	xp: number;
}

const CLEARING_PLAYLISTS: ReadonlySet<string> = new Set(
	PLAYLISTS.filter((playlist) => playlist.mode === "rift").map(
		(playlist) => playlist.id
	)
);

const MISSION_NAMES: ReadonlyMap<string, string> = new Map(
	[...MVM_MISSIONS, ...WORKSHOP_MISSIONS].map((mission): [string, string] => [
		missionKey(mission.popfile),
		mission.name,
	])
);

const CLASS_LABELS: ReadonlyMap<string, string> = new Map(
	CLASS_MASTERY.map((entry): [string, string] => [entry.id, entry.label])
);

/** True when runs of this playlist can earn class clears. */
export function playlistEarnsClassClears(
	playlistId: string | null | undefined
): boolean {
	return Boolean(playlistId && CLEARING_PLAYLISTS.has(playlistId));
}

export function isTfClassId(value: unknown): value is TfClassId {
	return (
		typeof value === "string" &&
		(TF_CLASS_IDS as readonly string[]).includes(value)
	);
}

/** "Doe's Drill" for a mission's key, or the key when the catalogs lack it. */
export function classClearMissionName(missionId: string): string {
	return MISSION_NAMES.get(missionKey(missionId)) ?? missionId;
}

/** "Medic" for a class id. */
export function classClearClassLabel(classId: string): string {
	return CLASS_LABELS.get(classId as MasteryClassId) ?? classId;
}

/** The XP a mission's first completion as a class pays. */
export function classMissionClearXp(waves: number): number {
	return Math.min(
		CLASS_MISSION_CLEAR_XP_MAX,
		Math.max(
			CLASS_MISSION_CLEAR_XP_MIN,
			CLASS_MISSION_CLEAR_XP_PER_WAVE * waves
		)
	);
}

export function classClearKey(
	steamId: string,
	missionId: string,
	classId: string,
	wave: number | null = null
): string {
	const mission = missionKey(missionId);
	return wave === null
		? `${steamId}:${mission}:${classId}`
		: `${steamId}:${mission}:w${wave}:${classId}`;
}

export function classRosterKey(steamId: string, missionId: string): string {
	return `${steamId}:${missionKey(missionId)}:roster`;
}

/** The roster bonus of a mission, once all nine classes completed it. */
export function classRosterClear(
	steamId: string,
	missionId: string
): ClassClear {
	return {
		classId: null,
		key: classRosterKey(steamId, missionId),
		kind: "roster",
		missionId: missionKey(missionId),
		wave: null,
		xp: CLASS_ROSTER_XP,
	};
}

/** The part of a run report class clears read. */
export interface ClassClearRun {
	/** The class the merc finished the run on. */
	classId?: string | null;
	/** True when the run counts as completed for this merc. */
	completed: boolean;
	missionId: string;
	/** The class each of `wavesCompleted` was cleared as, in the same order. */
	waveClasses?: readonly (string | null)[];
	wavesCompleted?: readonly number[];
}

/**
 * Every class clear a run could earn its merc: one per wave cleared as a
 * known class, and the mission's when the merc completed it. Clears already
 * earned are among them; the store keeps only the first of each key. Empty
 * for a playlist that has nothing to clear or a mission the catalogs lack.
 */
export function classClearsOfRun(
	steamId: string,
	playlistId: string | null | undefined,
	run: ClassClearRun
): ClassClear[] {
	if (!playlistEarnsClassClears(playlistId)) {
		return [];
	}
	const waves = findMissionWaves(run.missionId);
	if (!waves) {
		return [];
	}
	const missionId = missionKey(run.missionId);
	const clears: ClassClear[] = [];
	const seen = new Set<string>();
	const cleared = run.wavesCompleted ?? [];
	for (const [index, wave] of cleared.entries()) {
		const classId = run.waveClasses?.[index];
		if (
			!(isTfClassId(classId) && Number.isInteger(wave)) ||
			wave < 1 ||
			wave > waves
		) {
			continue;
		}
		const key = classClearKey(steamId, missionId, classId, wave);
		if (seen.has(key)) {
			continue;
		}
		seen.add(key);
		clears.push({
			classId,
			key,
			kind: "wave",
			missionId,
			wave,
			xp: CLASS_WAVE_CLEAR_XP,
		});
	}
	if (run.completed && isTfClassId(run.classId)) {
		clears.push({
			classId: run.classId,
			key: classClearKey(steamId, missionId, run.classId),
			kind: "mission",
			missionId,
			wave: null,
			xp: classMissionClearXp(waves),
		});
	}
	return clears;
}

/** What a merc has cleared of one mission, by class. */
export interface MissionClassClears {
	/** The classes the mission was completed as. */
	classes: TfClassId[];
	missionId: string;
	/** True once all nine classes completed it. */
	roster: boolean;
	/** The waves cleared, by class. */
	waves: Partial<Record<TfClassId, number[]>>;
}

/** The XP a mission still has in class clears for a merc, given what they cleared. */
export function classClearXpLeft(
	missionId: string,
	cleared: MissionClassClears | undefined
): number {
	const waves = findMissionWaves(missionKey(missionId));
	if (!waves) {
		return 0;
	}
	let left = 0;
	for (const classId of TF_CLASS_IDS) {
		const wavesDone = new Set(
			(cleared?.waves[classId] ?? []).filter(
				(wave) => wave >= 1 && wave <= waves
			)
		);
		left += (waves - wavesDone.size) * CLASS_WAVE_CLEAR_XP;
		if (!cleared?.classes.includes(classId)) {
			left += classMissionClearXp(waves);
		}
	}
	return left + (cleared?.roster ? 0 : CLASS_ROSTER_XP);
}

type StoredClear = Pick<ClassClear, "classId" | "kind" | "missionId" | "wave">;

/** Adds one stored clear to its mission's entry. */
function addClassClear(entry: MissionClassClears, clear: StoredClear): void {
	if (clear.kind === "roster") {
		entry.roster = true;
		return;
	}
	if (!isTfClassId(clear.classId)) {
		return;
	}
	if (clear.kind === "mission") {
		if (!entry.classes.includes(clear.classId)) {
			entry.classes.push(clear.classId);
		}
		return;
	}
	if (clear.wave === null) {
		return;
	}
	const waves = entry.waves[clear.classId] ?? [];
	if (!waves.includes(clear.wave)) {
		waves.push(clear.wave);
	}
	entry.waves[clear.classId] = waves.sort((a, b) => a - b);
}

/** Groups a merc's stored clears by mission, for the boards and the site. */
export function missionClassClears(
	clears: readonly StoredClear[]
): Map<string, MissionClassClears> {
	const byMission = new Map<string, MissionClassClears>();
	for (const clear of clears) {
		const missionId = missionKey(clear.missionId);
		let entry = byMission.get(missionId);
		if (!entry) {
			entry = { classes: [], missionId, roster: false, waves: {} };
			byMission.set(missionId, entry);
		}
		addClassClear(entry, clear);
	}
	for (const entry of byMission.values()) {
		entry.classes.sort(
			(a, b) => TF_CLASS_IDS.indexOf(a) - TF_CLASS_IDS.indexOf(b)
		);
	}
	return byMission;
}
