"use client";

// One run: its time, its place, and every wave split next to the record's,
// like the run report of a timer server. Each wave's own time is set against
// the wave record (timer-waves.ts), gold when this run holds it.

import type {
	TimerInvalid,
	TimerRunDetail,
	TimerSquadMember,
	TimerWaveRecord,
} from "@renown/game-data";
import {
	afkTimeText,
	findMapById,
	formatRunTime,
	lostTriesLabel,
	runAfkText,
	splitDeltas,
	staffRoleOf,
	TIMER_ALL_TIME,
	TIMER_CATEGORY_LABELS,
	timerInvalidWords,
	waveSegments,
} from "@renown/game-data";
import dynamic from "next/dynamic";
import { notFound } from "next/navigation";
import { useState } from "react";
import { useTimeZone } from "@/lib/time-zone/store";
import { useSession } from "@/lib/use-session";
import { useBoardShown } from "../board-gate";
import { ProfileCard } from "../cosmetics/profile-card";
import {
	lookOf,
	useCosmeticCatalog,
	usePlayerLooks,
	usePlayerPictures,
} from "../cosmetics/use-cosmetics";
import { useGateLoad } from "../records-gate-store";
import { ShareBar } from "../share-bar";
import {
	boardHref,
	formatRunDate,
	ordinal,
	parseTimerRun,
	periodLabel,
	recordsHref,
} from "../timer-view";
import {
	markSegments,
	parseWaveRecords,
	waveRecordsPath,
} from "../timer-waves";
import { useTimerAnswer } from "../use-timer";
import { MapLink } from "./map-link";
import {
	Delta,
	DeltaChart,
	EliteXpNote,
	RecordsLink,
	type RecordsShared,
	RunTime,
	TrackChip,
} from "./records-parts";
import { firstWait, RecordsWait } from "./records-wait";
import { Breakable, Rule } from "./shared";

/** Staff only, so nobody else loads it. */
const RunMark = dynamic(
	() => import("./records-run-staff").then((module) => module.RunMark),
	{ ssr: false }
);

/** What the run's time is to a merc of its squad, with their AFK time. */
function squadNote({ afk, fromStart }: TimerSquadMember): string {
	const away = afk ? runAfkText(afk) : null;
	if (!fromStart) {
		const late = "Joined late, so this time is not theirs";
		return away ? `${late}. ${away}` : late;
	}
	return away ?? "Played the whole run";
}

/** The mercs who were AFK in one wave: "Example Merc AFK 1 min of 2 min". */
function waveAfkNotes(
	squad: readonly TimerSquadMember[],
	wave: number
): { key: string; note: string }[] {
	return squad.flatMap((member) => {
		const part = member.afk?.waves.find((entry) => entry.wave === wave);
		return part
			? [
					{
						key: member.steamId,
						note: `${member.displayName} AFK ${afkTimeText(part)}`,
					},
				]
			: [];
	});
}

/** The splits of a run next to the record's, wave by wave. */
function SplitsLedger({
	isRecord,
	run,
	waves,
}: {
	isRecord: boolean;
	run: TimerRunDetail;
	/** The wave records of the mission and track; null until read. */
	waves: readonly TimerWaveRecord[] | null;
}) {
	const marks = markSegments(run, waves);
	const { record } = run;
	const segments = waveSegments(run.splitsMs);
	const recordSegments = record ? waveSegments(record.splitsMs) : [];
	const deltas = splitDeltas(run.splitsMs, record?.splitsMs);
	const best = segments.map((segment, position) => {
		const other = recordSegments[position];
		return typeof other === "number" && segment < other;
	});
	return (
		<div className="rn-paper rc-ledger">
			<table>
				<thead>
					<tr>
						<th scope="col">Wave</th>
						<th scope="col">Split</th>
						<th scope="col">
							Segment
							{waves && waves.length > 0 ? <small>Vs wave best</small> : null}
						</th>
						<th className="rc-hide-phone" scope="col">
							Record split
						</th>
						<th scope="col">Vs record</th>
					</tr>
				</thead>
				<tbody>
					{run.splitsMs.map((split, position) => {
						const wave = run.startWave + position;
						const segment = segments[position] ?? 0;
						const recordSplit = record?.splitsMs[position];
						const mark = marks[position];
						return (
							<tr key={wave}>
								<th scope="row">
									{wave}
									{waveAfkNotes(run.squad, wave).map(({ key, note }) => (
										<small className="rc-afk" key={key}>
											{note}
										</small>
									))}
								</th>
								<td>
									<RunTime ms={split} />
								</td>
								<td>
									<span
										className="rc-seg"
										data-gold={mark?.isRecord ? "" : undefined}
									>
										<RunTime ms={segment} />
									</span>
									{mark?.isRecord ? (
										<small className="rc-gold">Wave record</small>
									) : null}
									{mark && !mark.isRecord && mark.gapMs !== null ? (
										<small>
											<Delta ms={mark.gapMs} />
										</small>
									) : null}
									{best[position] && !(isRecord || mark?.isRecord) ? (
										<small className="rc-gold">Beat the record</small>
									) : null}
								</td>
								<td className="rc-hide-phone">
									{typeof recordSplit === "number" ? (
										<RunTime ms={recordSplit} />
									) : (
										"None"
									)}
								</td>
								<td>
									{isRecord ? (
										<span className="rc-delta">Record</span>
									) : (
										<Delta ms={deltas[position] ?? null} />
									)}
								</td>
							</tr>
						);
					})}
				</tbody>
				<tfoot>
					<tr>
						<th scope="row">Total</th>
						<td>
							<RunTime ms={run.timeMs} />
						</td>
						<td />
						<td className="rc-hide-phone">
							{record ? <RunTime ms={record.timeMs} /> : "None"}
						</td>
						<td>
							{record && !isRecord ? (
								<Delta ms={run.timeMs - record.timeMs} />
							) : null}
						</td>
					</tr>
				</tfoot>
			</table>
		</div>
	);
}

/** What the splits are measured against. */
function splitsNote(run: TimerRunDetail, isRecord: boolean): string {
	if (run.invalid) {
		return "An invalid run is not set against the record";
	}
	if (isRecord) {
		return "This run is the record";
	}
	return run.record
		? `Against the record, ${formatRunTime(run.record.timeMs)}`
		: "No record to compare";
}

/** What the time is worth, or the reason why the run does not count. */
function RunStanding({
	isRecord,
	run,
}: {
	isRecord: boolean;
	run: TimerRunDetail;
}) {
	const { invalid, place, record } = run;
	if (invalid) {
		return (
			<>
				<span
					className="rn-stamp rc-report__stamp"
					data-invalid=""
					data-testid="run-invalid"
				>
					Invalid
				</span>
				<span className="rc-report__place">{timerInvalidWords(invalid)}</span>
			</>
		);
	}
	if (isRecord) {
		return <span className="rn-stamp rc-report__stamp">World record</span>;
	}
	return (
		<>
			{record ? (
				<span className="rc-report__gap">
					<Delta ms={run.timeMs - record.timeMs} /> to the record
				</span>
			) : null}
			{place ? (
				<span className="rc-report__place">
					{ordinal(place)} place, all time
				</span>
			) : null}
		</>
	);
}

/** ", a new world record", ", 3rd place" or ", an invalid run". */
function shareStanding(run: TimerRunDetail, isRecord: boolean): string {
	if (run.invalid) {
		return ", an invalid run";
	}
	if (isRecord) {
		return ", a new world record";
	}
	return run.place ? `, ${ordinal(run.place)} place` : "";
}

export function RecordsRun({
	runId,
	shared,
}: {
	runId: string;
	shared: RecordsShared;
}) {
	const zone = useTimeZone();
	const { index } = shared;
	const staff = staffRoleOf(
		(useSession().data?.user as { role?: unknown } | undefined)?.role
	);
	// What staff changed on this page, before the API's own answer has it.
	const [marked, setMarked] = useState<{
		invalid: TimerInvalid | null;
		runId: string;
	} | null>(null);
	const answer = useTimerAnswer(
		index.status === "ready" ? `/runs/${encodeURIComponent(runId)}` : null,
		parseTimerRun
	);
	// The all-time wave records that this run's waves are set against.
	const waveAnswer = useTimerAnswer(
		answer.status === "ready"
			? waveRecordsPath(
					answer.data.missionId,
					answer.data.track,
					"any",
					TIMER_ALL_TIME
				)
			: null,
		parseWaveRecords
	);
	const hub = recordsHref({
		kind: "hub",
		period: TIMER_ALL_TIME,
		track: null,
		view: "missions",
	});
	// One batched request for the whole squad's looks and Steam pictures.
	const squadIds =
		answer.status === "ready"
			? answer.data.squad.map((member) => member.steamId)
			: [];
	const looks = usePlayerLooks(squadIds);
	const pictures = usePlayerPictures(squadIds);
	const catalogAnswer = useCosmeticCatalog();
	const catalog = catalogAnswer.status === "ready" ? catalogAnswer.data : [];

	// A board of one run (board-gate.tsx). One that is not on the boards is
	// not found, as its address says from the server (lib/records-gate.ts).
	const gate = useGateLoad();
	const shown = useBoardShown(
		"timer",
		answer.status === "ready" ? [answer.data] : []
	);
	if (answer.status === "missing") {
		notFound();
	}
	if (answer.status !== "ready" || !shown) {
		const wait = firstWait(index, answer, gate);
		return <RecordsWait load={wait} what="this run" />;
	}

	const invalid =
		marked?.runId === answer.data.runId
			? marked.invalid
			: (answer.data.invalid ?? null);
	// A run that does not count stands on its own: no place, no record.
	const run: TimerRunDetail = invalid
		? { ...answer.data, invalid, place: null, record: null }
		: { ...answer.data, invalid };
	const { record } = run;
	const isRecord = record?.runId === run.runId;
	const deltas = splitDeltas(run.splitsMs, record?.splitsMs);
	const board = boardHref(run.missionId, run.track, {
		category: run.category,
	});
	const map = findMapById(run.mapId)?.label ?? run.mapId;
	const lost = lostTriesLabel(run.lostTries);
	const late = run.squad.filter((member) => !member.fromStart);

	return (
		<>
			<nav aria-label="Records" className="rc-crumbs">
				<RecordsLink href={hub}>Records</RecordsLink>
				<span aria-hidden="true">/</span>
				<RecordsLink href={board}>{run.title}</RecordsLink>
				<span aria-hidden="true">/</span>
				<span>Run</span>
			</nav>

			<header className="rn-paper rc-report">
				<div className="rc-report__what">
					<p className="rc-report__kicker">Run report</p>
					<h2>
						<Breakable text={run.title} />
					</h2>
					<p className="rc-report__meta">
						<TrackChip track={run.track} />
						<span>
							<MapLink fallback={map} mapId={run.mapId} />
							{map ? " · " : ""}
							{run.splitsMs.length} wave{run.splitsMs.length === 1 ? "" : "s"}
							{run.startWave > 1 ? `, from wave ${run.startWave}` : ""}
						</span>
					</p>
					<p className="rc-report__meta">
						<span>{formatRunDate(run.finishedAt, zone)}</span>
						{run.seasonId ? (
							<span>{periodLabel(run.seasonId, shared.season)}</span>
						) : null}
						<span>{TIMER_CATEGORY_LABELS[run.category]} board</span>
						{lost ? <span>{lost}, not in the time</span> : null}
						<EliteXpNote run={run} />
					</p>
				</div>
				<div className="rc-report__time">
					<span className="rc-report__label">Time</span>
					<RunTime ms={run.timeMs} />
					<RunStanding isRecord={isRecord} run={run} />
					<RecordsLink action className="rn-btn rn-btn--sm" href={board}>
						Open the board
					</RecordsLink>
					{staff ? (
						<RunMark
							invalid={invalid}
							onMarked={(mark) =>
								setMarked({ invalid: mark, runId: run.runId })
							}
							runId={run.runId}
						/>
					) : null}
				</div>
			</header>
			<ShareBar
				className="rc-share"
				text={`${run.title} in ${formatRunTime(run.timeMs)}${shareStanding(run, isRecord)} on Renown`}
				title={`${run.title} run report`}
			/>

			<div className="rc-runcols">
				<section aria-label="Splits">
					<Rule note={splitsNote(run, isRecord)}>Splits</Rule>
					<SplitsLedger
						isRecord={isRecord}
						run={run}
						waves={
							waveAnswer.status === "ready" && !invalid
								? waveAnswer.data.waves
								: null
						}
					/>
				</section>

				<div className="rc-side">
					{record && !isRecord ? (
						<section aria-label="Gap to the record">
							<Rule>Gap by wave</Rule>
							<div className="rn-panel rc-chartbox">
								<DeltaChart deltas={deltas} startWave={run.startWave} />
							</div>
						</section>
					) : null}
					<section aria-label="Squad">
						<Rule
							note={`${run.squad.length} merc${run.squad.length === 1 ? "" : "s"}`}
						>
							Squad
						</Rule>
						<ul className="rn-rows rc-mercs">
							{run.squad.map((member) => (
								<li key={member.steamId}>
									<RecordsLink
										className={`rn-row ${member.steamId === shared.mySteamId ? "is-you" : ""}`}
										href={recordsHref({
											kind: "player",
											steamId: member.steamId,
										})}
									>
										<span className="rn-row__name">
											<ProfileCard
												look={lookOf(
													{
														avatarUrl: pictures.get(member.steamId) ?? null,
														displayName: member.displayName,
														steamId: member.steamId,
													},
													looks.get(member.steamId),
													catalog
												)}
												size="row"
											/>
											<small>{squadNote(member)}</small>
										</span>
										{member.fromStart ? null : (
											<span className="rn-tag rc-late">Joined late</span>
										)}
										{member.afk ? (
											<span className="rn-tag rc-late">AFK</span>
										) : null}
									</RecordsLink>
								</li>
							))}
						</ul>
						{late.length > 0 ? (
							<p className="rc-hint">
								A merc who joins after the first wave helps the squad, but the
								time only counts for mercs who were there from the start.
							</p>
						) : null}
					</section>
				</div>
			</div>
		</>
	);
}
