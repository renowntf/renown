"use client";

// The runs of one board as the page draws them: a row of the list, a top
// time on its paper card (world record, season record, your best), and the
// three fastest on the podium. Each merc wears their cosmetics, fetched once
// for the whole board.

import {
	holdsRunTime,
	lostTriesLabel,
	type TimerBoardRow,
	type TimerSquadMember,
} from "@renown/game-data";
import { useTimeZone } from "@/lib/time-zone/store";
import { Board } from "../board-gate";
import type { CardLook } from "../cosmetics/types";
import { formatRunDate, ordinal, recordsHref } from "../timer-view";
import { Podium } from "./podium";
import { type PodiumPlace, podiumSquadMerc } from "./podium-places";
import {
	Delta,
	PlaceCoin,
	RecordsLink,
	RunTime,
	SquadNames,
} from "./records-parts";
import { useRowLooks } from "./records-view-looks";
import { formatNumber } from "./shared";

export type BoardLooks = ReadonlyMap<string, CardLook>;

/** Every merc's cosmetics on a board: one batched request for the page. */
export function useBoardLooks(
	rows: readonly ({ squad: readonly TimerSquadMember[] } | null | undefined)[]
): BoardLooks {
	const members = rows.flatMap((row) => row?.squad ?? []);
	const lookFor = useRowLooks(members);
	const looks = new Map<string, CardLook>();
	for (const member of members) {
		if (!looks.has(member.steamId)) {
			looks.set(member.steamId, lookFor(member));
		}
	}
	return looks;
}

/** The signed-in merc ran in this squad. */
function ranIn(row: TimerBoardRow, you: string | null): boolean {
	return you !== null && row.squad.some((member) => member.steamId === you);
}

/** "Record" on first place, else how far behind it. */
function RecordGap({ row }: { row: TimerBoardRow }) {
	return row.place === 1 ? "Record" : <Delta ms={row.gapMs} />;
}

/** " · 2 lost tries" after the date of a run that lost waves. */
function LostTries({ row }: { row: TimerBoardRow }) {
	const label = lostTriesLabel(row.lostTries);
	return label ? (
		<>
			{" · "}
			<span className="rc-whole">{label}</span>
		</>
	) : null;
}

/** The three fastest runs of a board, on the podium. Every name opens its
 * merc; the time opens the run. */
export function BoardPodium({
	looks,
	rows,
	you,
}: {
	looks?: BoardLooks;
	rows: readonly TimerBoardRow[];
	you: string | null;
}) {
	const zone = useTimeZone();
	const places: PodiumPlace[] = rows.map((row) => {
		const finishers = row.squad.filter(holdsRunTime);
		const lead = finishers[0]?.displayName ?? row.squad[0]?.displayName;
		const merc = podiumSquadMerc(row.squad);
		return {
			...merc,
			avatarUrl: merc ? (looks?.get(merc.steamId)?.avatarUrl ?? null) : null,
			detail: (
				<>
					<RecordGap row={row} />
					{" · "}
					{formatRunDate(row.finishedAt, zone)}
					<LostTries row={row} />
				</>
			),
			key: row.runId,
			name: <SquadNames linked looks={looks} squad={row.squad} you={you} />,
			plainName: lead ?? "Squad",
			value: (
				<RecordsLink
					href={recordsHref({ kind: "run", runId: row.runId })}
					label={`${ordinal(row.place)} place time. Open the run.`}
				>
					<RunTime ms={row.timeMs} />
				</RecordsLink>
			),
			you: ranIn(row, you),
		};
	});
	return <Podium entries={places} />;
}

/** One of the top times over the board, on its paper card; a board of
 *  one row (board-gate.tsx), left out while nobody holds it. */
export function TopRun({
	kind,
	label,
	looks,
	row,
	sumOfBestMs = null,
	you,
}: {
	kind: "record" | "season" | "you";
	label: string;
	looks?: BoardLooks;
	row: TimerBoardRow | null;
	/** The board's wave records added up, under the record. */
	sumOfBestMs?: number | null;
	you: string | null;
}) {
	const zone = useTimeZone();
	return (
		<Board kind="timer" rows={row ? [row] : []}>
			<div className="rn-paper rc-top" data-kind={kind}>
				<p className="rc-top__label">{label}</p>
				{row ? (
					<>
						<RecordsLink
							className="rc-top__time"
							href={recordsHref({ kind: "run", runId: row.runId })}
						>
							<RunTime ms={row.timeMs} />
						</RecordsLink>
						<p className="rc-top__who">
							<SquadNames linked looks={looks} squad={row.squad} you={you} />
						</p>
						<p className="rc-top__when">
							{kind === "you" ? `${ordinal(row.place)} place · ` : null}
							{formatRunDate(row.finishedAt, zone)}
							<LostTries row={row} />
						</p>
						{sumOfBestMs ? (
							<p className="rc-top__sob">
								Sum of best <RunTime ms={sumOfBestMs} />
								{sumOfBestMs < row.timeMs ? (
									<Delta ms={sumOfBestMs - row.timeMs} />
								) : null}
							</p>
						) : null}
					</>
				) : null}
			</div>
		</Board>
	);
}

/** One run of the list under the podium. The whole row opens the run. */
export function BoardRow({
	looks,
	row,
	you,
}: {
	looks?: BoardLooks;
	row: TimerBoardRow;
	you: string | null;
}) {
	const zone = useTimeZone();
	const lost = lostTriesLabel(row.lostTries);
	return (
		<RecordsLink
			className={`rn-row rc-run ${ranIn(row, you) ? "is-you" : ""}`}
			href={recordsHref({ kind: "run", runId: row.runId })}
			label={`${ordinal(row.place)} place, ${row.squad
				.filter(holdsRunTime)
				.map((member) => member.displayName)
				.join(", ")}. Open the run.`}
		>
			<PlaceCoin place={row.place} />
			<span className="rn-row__name">
				<SquadNames faces looks={looks} squad={row.squad} you={you} />
				<small className="rc-show-phone">
					{formatRunDate(row.finishedAt, zone)}
				</small>
				{lost ? <small>{lost}</small> : null}
			</span>
			<span className="rc-run__time">
				<RunTime ms={row.timeMs} />
				<small className="rc-show-phone">
					<RecordGap row={row} />
				</small>
			</span>
			<span className="rc-run__gap rc-hide-phone">
				{row.place === 1 ? (
					<span className="rc-wr-mark">Record</span>
				) : (
					<Delta ms={row.gapMs} />
				)}
			</span>
			<span className="rc-num rc-hide-phone">{formatNumber(row.points)}</span>
			<span className="rc-run__date rc-hide-phone">
				{formatRunDate(row.finishedAt, zone)}
			</span>
		</RecordsLink>
	);
}
