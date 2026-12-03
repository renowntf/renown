import {
	type TimerRanking,
	type TimerRankingRow,
	timerTierForPlace,
} from "@renown/game-data";
import type { Db } from "mongodb";

import { readPlayerClasses } from "./player-class";
import { type RankedBoard, readPeriodBoards } from "./timer-boards";

// The timer points ranking: every merc's points over the boards of a period.

/** How many places of the points ranking stand on its podium. */
const PODIUM_PLACES = 3;

interface MercTally {
	displayName: string;
	firstSeen: number;
	latest: string;
	points: number;
	records: number;
	runs: number;
	steamId: string;
}

function rankMercs(
	boards: ReadonlyMap<string, RankedBoard>
): TimerRankingRow[] {
	const tallies = new Map<string, MercTally>();
	for (const board of boards.values()) {
		for (const run of board.runs) {
			for (const member of run.members) {
				const tally = tallies.get(member.steamId) ?? {
					displayName: member.displayName,
					firstSeen: Number.POSITIVE_INFINITY,
					latest: "",
					points: 0,
					records: 0,
					runs: 0,
					steamId: member.steamId,
				};
				tally.points += run.points;
				tally.runs += 1;
				if (run.place === 1) {
					tally.records += 1;
				}
				if (run.finishedAt > tally.latest) {
					tally.latest = run.finishedAt;
					tally.displayName = member.displayName;
				}
				tally.firstSeen = Math.min(tally.firstSeen, member.firstSeen);
				tallies.set(member.steamId, tally);
			}
		}
	}
	const ordered = [...tallies.values()]
		.filter((tally) => tally.points > 0)
		.sort(
			(a, b) =>
				b.points - a.points ||
				b.records - a.records ||
				a.firstSeen - b.firstSeen ||
				a.steamId.localeCompare(b.steamId)
		);
	return ordered.map((tally, index) => ({
		displayName: tally.displayName,
		place: index + 1,
		points: tally.points,
		records: tally.records,
		runs: tally.runs,
		steamId: tally.steamId,
		tierId: timerTierForPlace(index + 1, ordered.length).id,
	}));
}

/**
 * Every ranked merc of one period. The first-seen tie break uses the
 * earliest first finish of any board the merc holds a time on.
 */
export async function readRankingRows(
	db: Db,
	period: string
): Promise<TimerRankingRow[]> {
	return rankMercs(await readPeriodBoards(db, period));
}

/**
 * Gives the podium places of a ranking page their merc's class. A failed
 * read leaves the classes off, never the ranking.
 */
async function withPodiumClasses(
	db: Db,
	rows: TimerRankingRow[]
): Promise<TimerRankingRow[]> {
	const podium = rows.filter((row) => row.place <= PODIUM_PLACES);
	if (podium.length === 0) {
		return rows;
	}
	const classes = await readPlayerClasses(
		db,
		podium.map((row) => row.steamId)
	).catch(() => null);
	if (!classes) {
		return rows;
	}
	return rows.map((row) =>
		row.place <= PODIUM_PLACES
			? { ...row, classId: classes.get(row.steamId) ?? null }
			: row
	);
}

export async function readTimerRanking(
	db: Db,
	period: string,
	page: { limit: number; offset: number },
	you: string | undefined,
	/** A country filter: only these mercs, placed again from 1, points kept. */
	only?: readonly string[]
): Promise<TimerRanking> {
	const all = await readRankingRows(db, period);
	const kept = only ? new Set(only) : null;
	const rows = kept
		? all
				.filter((row) => kept.has(row.steamId))
				.map((row, index) => ({ ...row, place: index + 1 }))
		: all;
	return {
		period,
		ranked: rows.length,
		rows: await withPodiumClasses(
			db,
			rows.slice(page.offset, page.offset + page.limit)
		),
		you: you ? (rows.find((row) => row.steamId === you) ?? null) : null,
	};
}
