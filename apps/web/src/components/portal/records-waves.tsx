"use client";

// Wave by wave: each run's own time on every wave (its splits less the one
// before), and the wave records, the fastest each wave was cleared in on the
// board. On the board page (records-board.tsx), and under a merc's personal
// bests (records-player.tsx). Reading and marking: timer-waves.ts.

import type {
	TimerBoardRow,
	TimerWaveRecord,
	TimerWaveRecords,
} from "@renown/game-data";
import { formatRunTime } from "@renown/game-data";
import { useTimeZone } from "@/lib/time-zone/store";
import { Board } from "../board-gate";
import { formatRunDate, ordinal, recordsHref } from "../timer-view";
import { type MarkedSegment, markSegments, wavesOf } from "../timer-waves";
import type { BoardLooks } from "./records-board-runs";
import {
	Delta,
	PlaceCoin,
	RecordsLink,
	RunTime,
	SquadNames,
} from "./records-parts";
import { Rule } from "./shared";

function ranIn(row: TimerBoardRow, you: string | null): boolean {
	return you !== null && row.squad.some((member) => member.steamId === you);
}

function runHref(runId: string): string {
	return recordsHref({ kind: "run", runId });
}

/** A wave's time, gold when it is the wave record. */
function Segment({ mark }: { mark: MarkedSegment | undefined }) {
	if (!mark) {
		return null;
	}
	return (
		<span
			className="rc-seg"
			data-gold={mark.isRecord ? "" : undefined}
			title={mark.isRecord ? "Wave record" : undefined}
		>
			<RunTime ms={mark.segmentMs} />
		</span>
	);
}

/** One run's waves on a phone, opened from its row. */
function PhoneSplits({
	looks,
	records,
	row,
	you,
}: {
	looks?: BoardLooks;
	records: readonly TimerWaveRecord[];
	row: TimerBoardRow;
	you: string | null;
}) {
	return (
		<details className="rc-splitrow">
			<summary className={`rn-row rc-run ${ranIn(row, you) ? "is-you" : ""}`}>
				<PlaceCoin place={row.place} />
				<span className="rn-row__name">
					<SquadNames faces looks={looks} squad={row.squad} you={you} />
				</span>
				<span className="rc-run__time">
					<RunTime ms={row.timeMs} />
					<small className="rc-splitrow__more">Splits</small>
				</span>
			</summary>
			<ol className="rc-splitrow__waves">
				{markSegments(row, records).map((mark) => (
					<li data-gold={mark.isRecord ? "" : undefined} key={mark.wave}>
						<span>Wave {mark.wave}</span>
						<RunTime ms={mark.segmentMs} />
						{mark.isRecord ? (
							<small className="rc-gold">Wave record</small>
						) : null}
						{!mark.isRecord && mark.gapMs !== null ? (
							<Delta ms={mark.gapMs} />
						) : null}
					</li>
				))}
			</ol>
			<RecordsLink className="rc-splitrow__open" href={runHref(row.runId)}>
				Open the run
			</RecordsLink>
		</details>
	);
}

/** Every run of the page, wave by wave: a table on a wide screen, a row that
 *  opens on a phone. Gold marks a wave record. */
export function WaveSplits({
	looks,
	records,
	rows,
	you,
}: {
	looks?: BoardLooks;
	records: TimerWaveRecords | null;
	rows: readonly TimerBoardRow[];
	you: string | null;
}) {
	const timed = rows.filter((row) => row.splitsMs.length > 0);
	const waves = wavesOf(timed);
	if (waves.length === 0) {
		return null;
	}
	const best = records?.waves ?? [];
	const bestOf = new Map(best.map((entry) => [entry.wave, entry]));
	const sum = records?.sumOfBestMs ?? null;
	return (
		<section aria-label="Wave splits" className="rc-splits">
			<Rule note="Each wave's own time">Wave splits</Rule>
			<div className="rn-paper rc-ledger rc-splits__sheet rc-hide-phone">
				<table>
					<thead>
						<tr>
							<th scope="col">Place</th>
							<th className="rc-splits__squad" scope="col">
								Squad
							</th>
							{waves.map((wave) => (
								<th key={wave} scope="col">
									W{wave}
								</th>
							))}
							<th scope="col">Time</th>
						</tr>
					</thead>
					<tbody>
						{timed.map((row) => {
							const marks = new Map(
								markSegments(row, best).map((mark) => [mark.wave, mark])
							);
							return (
								<tr
									className={ranIn(row, you) ? "is-you" : undefined}
									key={row.runId}
								>
									<th scope="row">{row.place}</th>
									<td className="rc-splits__squad">
										<RecordsLink
											href={runHref(row.runId)}
											label={`${ordinal(row.place)} place. Open the run.`}
										>
											<SquadNames looks={looks} squad={row.squad} you={you} />
										</RecordsLink>
									</td>
									{waves.map((wave) => (
										<td key={wave}>
											<Segment mark={marks.get(wave)} />
										</td>
									))}
									<td>
										<RecordsLink href={runHref(row.runId)}>
											<RunTime ms={row.timeMs} />
										</RecordsLink>
									</td>
								</tr>
							);
						})}
					</tbody>
					{bestOf.size > 0 ? (
						<tfoot>
							<tr>
								<th colSpan={2} scope="row">
									Wave records
								</th>
								{waves.map((wave) => {
									const entry = bestOf.get(wave);
									return (
										<td key={wave}>
											{entry ? <RunTime ms={entry.segmentMs} /> : null}
										</td>
									);
								})}
								<td>
									{sum ? (
										<>
											<small>Sum of best</small>
											<RunTime ms={sum} />
										</>
									) : null}
								</td>
							</tr>
						</tfoot>
					) : null}
				</table>
			</div>
			<ol className="rn-rows rc-splitlist rc-show-phone">
				{timed.map((row) => (
					<li key={row.runId}>
						<PhoneSplits looks={looks} records={best} row={row} you={you} />
					</li>
				))}
			</ol>
		</section>
	);
}

/** The fastest each wave of the board was cleared in, who did it and when,
 *  with the sum of them against the record. Nothing while the board has no
 *  runs. */
export function WaveRecordsBoard({
	looks,
	recordMs,
	records,
	you,
}: {
	looks?: BoardLooks;
	/** The board's record time, to set the sum of best against. */
	recordMs: number | null;
	records: TimerWaveRecords | null;
	you: string | null;
}) {
	const zone = useTimeZone();
	const waves = records?.waves ?? [];
	const sum = records?.sumOfBestMs ?? null;
	return (
		<Board kind="timer" rows={waves}>
			<section aria-label="Wave records" className="rc-waverecs">
				<Rule note={sum ? `Sum of best ${formatRunTime(sum)}` : undefined}>
					Wave records
				</Rule>
				<div className="rn-paper rc-ledger rc-waverecs__sheet">
					<table>
						<thead>
							<tr>
								<th scope="col">Wave</th>
								<th scope="col">Best</th>
								<th className="rc-waverecs__squad" scope="col">
									Squad
								</th>
								<th className="rc-hide-phone" scope="col">
									Date
								</th>
							</tr>
						</thead>
						<tbody>
							{waves.map((entry) => (
								<tr key={entry.wave}>
									<th scope="row">{entry.wave}</th>
									<td>
										<RecordsLink
											className="rc-seg"
											href={runHref(entry.runId)}
											label={`Wave ${entry.wave} record, ${formatRunTime(entry.segmentMs)}. Open the run.`}
										>
											<RunTime ms={entry.segmentMs} />
										</RecordsLink>
									</td>
									<td className="rc-waverecs__squad">
										<SquadNames
											faces
											linked
											looks={looks}
											squad={entry.squad}
											you={you}
										/>
										<small className="rc-show-phone">
											{formatRunDate(entry.finishedAt, zone)}
										</small>
									</td>
									<td className="rc-hide-phone">
										{formatRunDate(entry.finishedAt, zone)}
									</td>
								</tr>
							))}
						</tbody>
						{sum ? (
							<tfoot>
								<tr>
									<th scope="row">Sum</th>
									<td>
										<RunTime ms={sum} />
									</td>
									<td className="rc-waverecs__squad">
										{recordMs ? (
											<span className="rc-waverecs__vs">
												{sum === recordMs ? (
													"The same as the record"
												) : (
													<>
														<Delta ms={sum - recordMs} /> to the record,{" "}
														{formatRunTime(recordMs)}
													</>
												)}
											</span>
										) : null}
									</td>
									<td className="rc-hide-phone" />
								</tr>
							</tfoot>
						) : null}
					</table>
				</div>
			</section>
		</Board>
	);
}

/** A personal best's waves: in a line on a wide screen, opened on a phone. */
export function RunSplits({
	run,
}: {
	run: { runId: string; splitsMs: readonly number[]; startWave?: number };
}) {
	const marks = markSegments(run, null);
	if (marks.length === 0) {
		return null;
	}
	const list = (
		<ol className="rc-chips">
			{marks.map((mark) => (
				<li key={mark.wave}>
					<small>W{mark.wave}</small>
					<RunTime ms={mark.segmentMs} />
				</li>
			))}
		</ol>
	);
	return (
		<div className="rc-pb__splits">
			<div className="rc-hide-phone">{list}</div>
			<details className="rc-show-phone">
				<summary>
					Splits, {marks.length} wave{marks.length === 1 ? "" : "s"}
				</summary>
				{list}
			</details>
		</div>
	);
}
