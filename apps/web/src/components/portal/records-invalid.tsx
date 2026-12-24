"use client";

// The runs of a board that do not count (something on the server changed the
// fight, or staff marked them): the switch that shows them, off until a merc
// turns it on, and their grey list under the board, without places.

import {
	lostTriesLabel,
	type TimerInvalidRun,
	timerInvalidWords,
} from "@renown/game-data";
import { useSyncExternalStore } from "react";
import { useTimeZone } from "@/lib/time-zone/store";
import {
	formatRunDate,
	parseTimerInvalidRuns,
	recordsHref,
} from "../timer-view";
import { useTimerAnswer } from "../use-timer";
import { type BoardRoute, invalidPath } from "./records-board-route";
import { type BoardLooks, useBoardLooks } from "./records-board-runs";
import { keptAnswer } from "./records-held";
import { RecordsLink, RunTime, SquadNames } from "./records-parts";
import { formatNumber, Rule } from "./shared";

/** Kept on the device, for every records board. */
const STORE_KEY = "renown:records-invalid";
const listeners = new Set<() => void>();
let shown: boolean | null = null;

function read(): boolean {
	if (shown === null) {
		try {
			shown = window.localStorage.getItem(STORE_KEY) === "on";
		} catch {
			shown = false;
		}
	}
	return shown;
}

function subscribe(listener: () => void): () => void {
	listeners.add(listener);
	return () => {
		listeners.delete(listener);
	};
}

function save(next: boolean): void {
	shown = next;
	try {
		window.localStorage.setItem(STORE_KEY, next ? "on" : "off");
	} catch {
		// It still holds for this visit.
	}
	for (const listener of listeners) {
		listener();
	}
}

/** Whether the merc asked to see invalid runs; off until the page mounted. */
export function useShowInvalid(): boolean {
	return useSyncExternalStore(subscribe, read, () => false);
}

export function InvalidSwitch() {
	const on = useShowInvalid();
	return (
		<label className="rn-push__switch rc-switch">
			<input
				aria-checked={on}
				checked={on}
				onChange={(event) => save(event.currentTarget.checked)}
				role="switch"
				type="checkbox"
			/>
			<span aria-hidden className="rn-push__track" />
			<span>Show invalid runs</span>
		</label>
	);
}

/** One run that does not count: grey, no place, with the reason. */
export function InvalidRow({
	looks,
	row,
	you,
}: {
	looks?: BoardLooks;
	row: TimerInvalidRun;
	you: string | null;
}) {
	const zone = useTimeZone();
	const lost = lostTriesLabel(row.lostTries);
	const why = timerInvalidWords(row.invalid);
	const names = row.squad
		.filter((member) => member.fromStart)
		.map((member) => member.displayName)
		.join(", ");
	return (
		<RecordsLink
			className="rn-row rc-run is-invalid"
			href={recordsHref({ kind: "run", runId: row.runId })}
			label={`Invalid run, ${names}. ${why}. Open the run.`}
		>
			<span className="rn-row__name">
				<SquadNames faces looks={looks} squad={row.squad} you={you} />
				<small>
					{why}
					{lost ? ` · ${lost}` : ""}
				</small>
			</span>
			<span className="rc-run__time">
				<RunTime ms={row.timeMs} />
				<small className="rc-show-phone">
					{formatRunDate(row.finishedAt, zone)}
				</small>
			</span>
			<span className="rc-run__date rc-hide-phone">
				{formatRunDate(row.finishedAt, zone)}
			</span>
		</RecordsLink>
	);
}

/** "3 runs", or "The newest 50 of 82 runs" when the list is cut. */
export function invalidNote(rows: number, total: number): string {
	return total > rows
		? `The newest ${formatNumber(rows)} of ${formatNumber(total)} runs`
		: `${formatNumber(total)} run${total === 1 ? "" : "s"}`;
}

/** The invalid runs of the board on screen, for the same squad size and
 *  period. Only asked for while the switch is on. */
export function InvalidRuns({
	route,
	you,
}: {
	route: BoardRoute;
	you: string | null;
}) {
	const answer = useTimerAnswer(invalidPath(route), parseTimerInvalidRuns);
	const list = keptAnswer(answer);
	const looks = useBoardLooks(list?.rows ?? []);
	if (!list) {
		return answer.status === "loading" ? null : (
			<p className="rc-hint">The invalid runs could not be loaded.</p>
		);
	}
	if (list.rows.length === 0) {
		return <p className="rc-hint">No invalid runs on this board.</p>;
	}
	return (
		<section aria-label="Invalid runs" className="rc-invalid">
			<Rule note={invalidNote(list.rows.length, list.total)}>Invalid runs</Rule>
			<ul className="rn-rows" data-loading={answer.status === "loading"}>
				{list.rows.map((row) => (
					<li key={row.runId}>
						<InvalidRow looks={looks} row={row} you={you} />
					</li>
				))}
			</ul>
		</section>
	);
}
