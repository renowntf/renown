// The words and numbers behind each records page's title, description and
// share card, read on the server. Every read may come back null (no API, a
// slow API, a run that is gone); each helper then falls back to words that
// need no data, so a link preview always shows something true.

import type {
	MemberCard,
	TimerIndex,
	TimerMissionSummary,
	TimerPlayer,
	TimerRunDetail,
	TimerSquadMember,
} from "@renown/game-data";
import {
	EVERY_AOT_ROUTE,
	findMapById,
	formatRunTime,
	holdsRunTime,
	MVM_MISSIONS,
	parseMemberCard,
	TIMER_TRACKS,
	timedSummaries,
	timerInvalidWords,
	WORKSHOP_MISSIONS,
} from "@renown/game-data";

import { ENLISTMENT_PATH, parseGateAnswer } from "@/components/parse-play-seed";
import { timerMissionId } from "@/components/records-routes";
import {
	parseTimerIndex,
	parseTimerPlayer,
	parseTimerRun,
} from "@/components/timer-parse";

import {
	type CallUpAnswer,
	type CallUpSender,
	NO_SUCH_CALL_UP,
	readCallUpAnswer,
} from "./call-up";
import { readApi, readApiAnswer } from "./server-api";

export function loadRun(runId: string): Promise<TimerRunDetail | null> {
	return readApi(
		`/api/renown/timer/runs/${encodeURIComponent(runId)}`,
		parseTimerRun
	);
}

/** What the API says about a call-up link: who sent it, that nobody has
 *  it, or null when the API cannot say. */
export function loadCallUp(code: string): Promise<CallUpAnswer> {
	return readApiAnswer(
		`/api/renown/call-up/${encodeURIComponent(code)}`,
		readCallUpAnswer
	);
}

/** Who sent a call-up link: the name they enlisted under and their recruit
 *  number. Null when nobody has that link, or the API cannot say. */
export async function loadCallUpSender(
	code: string
): Promise<CallUpSender | null> {
	const answer = await loadCallUp(code);
	return answer === NO_SUCH_CALL_UP ? null : answer;
}

/** True once play is open. False before that, and when the API cannot say. */
export async function loadPlayOpen(): Promise<boolean> {
	const gate = await readApi(ENLISTMENT_PATH, parseGateAnswer, {
		revalidateSeconds: 30,
	});
	return gate?.open === true;
}

export function loadPlayer(steamId: string): Promise<TimerPlayer | null> {
	return readApi(
		`/api/renown/timer/players/${encodeURIComponent(steamId)}`,
		parseTimerPlayer
	);
}

/** A merc's Renown ID card, or null when they have no number. */
export function loadMemberCard(steamId: string): Promise<MemberCard | null> {
	return readApi(
		`/api/renown/member-card/${encodeURIComponent(steamId)}`,
		parseMemberCard
	);
}

/** The mission's board a share card names: the full mission's, else the first
 *  other one with a time (Blitz, Elite Ops). Null when it has no time. */
export function topBoard(
	index: TimerIndex | null,
	missionId: string
): TimerMissionSummary | null {
	const boards = timedSummaries(index).filter(
		(board) => board.missionId === missionId
	);
	const track = TIMER_TRACKS.find((entry) =>
		boards.some((board) => board.track === entry)
	);
	return boards.find((board) => board.track === track) ?? null;
}

/** The all-time top of a mission, any category. */
export async function loadTopBoard(
	missionId: string
): Promise<TimerMissionSummary | null> {
	return topBoard(
		await readApi("/api/renown/timer", parseTimerIndex),
		missionId
	);
}

/** Who a share card names for a record: the mercs whose time it is, as the
 *  records page does. Not one who joined late or was AFK for most of it. */
export function recordHolders(squad: readonly TimerSquadMember[]): string {
	return squad
		.filter(holdsRunTime)
		.map((member) => member.displayName)
		.join(", ");
}

export interface MissionFacts {
	difficulty: string;
	mapId: string;
	name: string;
	waves: number;
}

/** A mission by the id its runs are kept under (the popfile, cleaned). */
export function missionByTimerId(missionId: string): MissionFacts | null {
	const mission = [...MVM_MISSIONS, ...WORKSHOP_MISSIONS].find(
		(entry) => timerMissionId(entry.popfile) === missionId
	);
	if (mission) {
		return {
			difficulty: mission.difficulty,
			mapId: mission.mapId,
			name: mission.name,
			waves: mission.waves,
		};
	}
	const route = EVERY_AOT_ROUTE.find(
		(entry) => timerMissionId(entry.popfile) === missionId
	);
	return route
		? {
				difficulty: route.difficulty,
				mapId: route.mapId,
				name: route.label,
				waves: route.waves,
			}
		: null;
}

export function mapLabel(mapId: string): string {
	return findMapById(mapId)?.label ?? mapId;
}

export function missionsOnMap(mapId: string): number {
	return (
		[...MVM_MISSIONS, ...WORKSHOP_MISSIONS].filter(
			(entry) => entry.mapId === mapId
		).length + EVERY_AOT_ROUTE.filter((entry) => entry.mapId === mapId).length
	);
}

/** "Doe's Drill in 12:34.567, 3rd place on Decoy" and the like. */
export function runSentence(run: TimerRunDetail): string {
	const map = mapLabel(run.mapId);
	const squad = run.squad.length;
	if (run.invalid) {
		return `${run.title} cleared in ${formatRunTime(run.timeMs)} on ${map}: an invalid run, so it holds no place. ${timerInvalidWords(run.invalid)}.`;
	}
	const isRecord = run.record?.runId === run.runId;
	const place = isRecord
		? "a world record"
		: run.place
			? `${ordinalWord(run.place)} place all time`
			: "a timed run";
	return `${run.title} cleared in ${formatRunTime(run.timeMs)} on ${map}: ${place}, ${squad} merc${squad === 1 ? "" : "s"}, ${run.splitsMs.length} wave${run.splitsMs.length === 1 ? "" : "s"}. Splits and the gap to the record on Renown.`;
}

export function ordinalWord(value: number): string {
	const tens = value % 100;
	if (tens >= 11 && tens <= 13) {
		return `${value}th`;
	}
	return `${value}${["th", "st", "nd", "rd"][value % 10] ?? "th"}`;
}
