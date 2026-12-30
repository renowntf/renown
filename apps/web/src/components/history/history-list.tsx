// The lines of an account history by day, with what the merc holds now
// above them (styles/account-history.css). No hooks: the tests draw it.

import type { AccountHistory, HistoryLine } from "@renown/game-data";

import { zoneDay, zoneTime } from "@/lib/time-zone/format";
import {
	amountWords,
	heldWords,
	lineWords,
	linesByDay,
} from "./history-words";

function Line({ line, zone }: Readonly<{ line: HistoryLine; zone: string }>) {
	const { about, title } = lineWords(line);
	return (
		<li className="ah-line" data-kind={line.kind} data-testid="history-line">
			<span className="ah-line__words">
				<strong>{title}</strong>
				{about ? <span>{about}</span> : null}
			</span>
			<span
				className="ah-line__amount"
				data-way={line.amount < 0 ? "spent" : "gained"}
			>
				{amountWords(line)}
			</span>
			<time dateTime={line.at}>{zoneTime(line.at, zone)}</time>
		</li>
	);
}

export function HistoryTotals({
	totals,
}: Readonly<{ totals: AccountHistory["totals"] }>) {
	return totals ? (
		<ul className="ah-totals" data-testid="history-totals">
			{(["xp", "bars", "items"] as const).map((kind) => (
				<li data-kind={kind} key={kind}>
					{heldWords(totals[kind], kind)}
				</li>
			))}
		</ul>
	) : null;
}

export function HistoryDays({
	lines,
	zone,
}: Readonly<{ lines: readonly HistoryLine[]; zone: string }>) {
	return linesByDay(lines, zone).map(({ day, lines: ofDay }) => (
		<section className="ah-day" key={`${day} ${ofDay[0]?.id}`}>
			<h2>{day}</h2>
			<ul>
				{ofDay.map((line) => (
					<Line key={line.id} line={line} zone={zone} />
				))}
			</ul>
		</section>
	));
}

/** From when the records are, and how long those of a match stay. */
export function HistorySince({
	since,
	zone,
}: Readonly<{ since: string | null; zone: string }>) {
	return (
		<p className="ah-since">
			{since
				? `XP from play, tokens and items earned in play are listed from ${zoneDay(since, zone)}. `
				: null}
			XP from play and tokens stay in the list for a year.
		</p>
	);
}
