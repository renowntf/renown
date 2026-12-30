"use client";

// What mercs reported from a trade. The words of the other merc stay closed
// until a member of staff asks for them, and the API writes down who did.
// Muting the writer is on the merc's own page.

import {
	type AdminTradeReport,
	type AdminTradeWords,
	CHAT_REPORT_REASON_LABELS,
	parseTradeReports,
	parseTradeWords,
} from "@renown/game-data";
import type { Route } from "next";
import Link from "next/link";
import { useState } from "react";

import { useTimeZone } from "@/lib/time-zone/store";

import { ShowMore } from "../support/support-parts";
import { adminAsk, adminWrite, shortWhen } from "./admin-api";
import { Facts, Row, Rows } from "./admin-rows";
import { LoadFailed, Refused } from "./admin-wait";
import { useStaffPages } from "./use-staff-pages";

const PATH = "/api/renown/admin/trades/reports";

function parsePage(value: unknown) {
	const answer = parseTradeReports(value);
	return answer && { items: answer.reports, next: answer.next };
}

/** Everything written in a reported trade, oldest first. */
function Words({ words }: Readonly<{ words: AdminTradeWords }>) {
	const zone = useTimeZone();
	return (
		<>
			{words.message ? (
				<p className="rn-staff__said">
					{words.message.by}: {`"${words.message.text}"`}
				</p>
			) : null}
			{words.lines.map((line, at) => (
				// biome-ignore lint/suspicious/noArrayIndexKey: the lines never move
				<p className="rn-staff__note" key={at}>
					{shortWhen(line.at, zone)} {line.by}: {`"${line.text}"`}
				</p>
			))}
		</>
	);
}

function ReportRow({
	onClosed,
	report,
}: Readonly<{ onClosed: () => void; report: AdminTradeReport }>) {
	const zone = useTimeZone();
	const [words, setWords] = useState<AdminTradeWords | null>(null);
	const [busy, setBusy] = useState(false);
	const [problem, setProblem] = useState<string | null>(null);
	const path = `${PATH}/${encodeURIComponent(report.id)}`;

	async function read() {
		setBusy(true);
		const answer = await adminAsk(`${path}/words`, {}, parseTradeWords);
		setBusy(false);
		setProblem("error" in answer ? answer.error : null);
		if ("data" in answer) {
			setWords(answer.data);
		}
	}
	async function close() {
		setBusy(true);
		const error = await adminWrite(`${path}/close`, {});
		setBusy(false);
		setProblem(error);
		if (!error) {
			onClosed();
		}
	}

	return (
		<Row
			buttons={
				<>
					{words ? null : (
						<button
							className="rn-btn rn-btn--sm"
							data-testid="trade-report-read"
							disabled={busy}
							onClick={read}
							type="button"
						>
							Read the words
						</button>
					)}
					<button
						className="rn-btn rn-btn--sm"
						data-testid="trade-report-close"
						disabled={busy}
						onClick={close}
						type="button"
					>
						Close report
					</button>
				</>
			}
			stacked
			testId="admin-trade-report"
		>
			<p className="rn-staff__said">
				<Link href={`/admin/players?q=${report.about.id}` as Route}>
					{report.about.name}
				</Link>{" "}
				reported by{" "}
				<Link href={`/admin/players?q=${report.by.id}` as Route}>
					{report.by.name}
				</Link>
			</p>
			<Facts
				facts={[
					CHAT_REPORT_REASON_LABELS[report.reason],
					shortWhen(report.at, zone),
				]}
			/>
			{report.note ? (
				<p className="rn-staff__note">Note: {report.note}</p>
			) : null}
			{words ? <Words words={words} /> : null}
			{problem ? <Refused text={problem} /> : null}
		</Row>
	);
}

/** The open reports; nothing at all when there are none. */
export function TradeReports() {
	const { data, failed, reload, showMore } = useStaffPages(PATH, parsePage);
	if (!(failed || data?.items.length)) {
		return null;
	}
	return (
		<section aria-labelledby="trade-reports" className="rn-panel admin-section">
			<div className="admin-section__heading">
				<h2 id="trade-reports">Reports</h2>
				<p>Your name is kept when you read the words.</p>
			</div>
			{failed ? <LoadFailed onRetry={reload} /> : null}
			<Rows testId="admin-trade-reports">
				{(data?.items ?? []).map((report) => (
					<ReportRow key={report.id} onClosed={reload} report={report} />
				))}
			</Rows>
			{data?.next ? (
				<ShowMore onMore={showMore} shown={data.items.length} />
			) : null}
		</section>
	);
}
