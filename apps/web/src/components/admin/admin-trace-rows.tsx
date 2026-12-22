"use client";

// The rows of the Trace section (admin-trace.tsx): one line per event, newest
// first, opening to its ids, stack, last steps and data. Every id is a link
// to its own search; a site stack reads through the live build's source maps.

import { useEffect, useState } from "react";

import { zoneWords } from "@/lib/time-zone/format";
import { useTimeZone } from "@/lib/time-zone/store";
import { readableStack, type SourceMap } from "@/lib/trace/source-map";

export type TraceKind = "api" | "game" | "report" | "sm-log" | "web";

export const TRACE_KINDS: readonly { label: string; value: TraceKind }[] = [
	{ label: "Site", value: "web" },
	{ label: "API", value: "api" },
	{ label: "Game", value: "game" },
	{ label: "Server logs", value: "sm-log" },
	{ label: "Reports", value: "report" },
];

/** One event as GET /api/renown/admin/trace answers it. */
export interface TraceRow {
	at: string;
	breadcrumbs?: { at: number; text: string; type: string }[];
	build?: { commit?: string; id?: string; version?: string };
	client?: Record<string, string>;
	data?: Record<string, unknown>;
	durationMs?: number;
	errorId?: string;
	event?: string;
	id: string;
	kind: TraceKind;
	level: "error" | "info" | "warn";
	map?: string;
	matchId?: string;
	message?: string;
	method?: string;
	path?: string;
	reportId?: string;
	requestId?: string;
	requestIds?: string[];
	serverId?: string;
	source: string;
	stack?: string;
	status?: number;
	steamId?: string;
	userId?: string;
}

/** How many lines open at once, and how many "Show more" adds. */
const TRACE_STEP = 25;

const KIND_LABEL = Object.fromEntries(
	TRACE_KINDS.map((kind) => [kind.value, kind.label])
) as Record<TraceKind, string>;

const TIME: Intl.DateTimeFormatOptions = {
	day: "numeric",
	hour: "2-digit",
	minute: "2-digit",
	month: "short",
	second: "2-digit",
};

function headline(row: TraceRow): string {
	if (row.kind === "api") {
		const error = row.message ? ` · ${row.message}` : "";
		return `${row.method ?? ""} ${row.path ?? ""} ${row.status ?? ""}${error}`.trim();
	}
	if (row.kind === "game" || row.kind === "report") {
		return [row.event, row.message].filter(Boolean).join(": ");
	}
	return row.message ?? row.event ?? "";
}

/** Where it happened: the page, the server and map, the browser. */
function place(row: TraceRow): string {
	const parts = [
		row.serverId,
		row.map,
		row.kind === "web" || row.kind === "report" ? row.path : null,
		row.client
			? [row.client.browser, row.client.os, row.client.device]
					.filter(Boolean)
					.join(" on ")
			: null,
		row.build?.version,
		row.durationMs === undefined ? null : `${Math.round(row.durationMs)} ms`,
	];
	return parts.filter(Boolean).join(" · ");
}

/** A player's errors, matches, rewards and reports, counted. */
export function TraceSummary({ rows }: { rows: TraceRow[] }) {
	const matches = new Set(rows.map((row) => row.matchId).filter(Boolean));
	const facts = [
		["Errors", rows.filter((row) => row.level === "error").length],
		["Matches", matches.size],
		["Rewards", rows.filter((row) => row.event === "reward").length],
		["Reports", rows.filter((row) => row.kind === "report").length],
	] as const;
	return (
		<dl className="admin-trace__summary">
			{facts.map(([label, count]) => (
				<div key={label}>
					<dt>{label}</dt>
					<dd>{count}</dd>
				</div>
			))}
		</dl>
	);
}

function IdLink({
	id,
	onSearch,
}: {
	id: string;
	onSearch: (q: string) => void;
}) {
	return (
		<button
			className="admin-trace__id"
			onClick={() => onSearch(id)}
			title="Search this id"
			type="button"
		>
			{id}
		</button>
	);
}

async function loadMap(url: string): Promise<SourceMap | null> {
	const response = await fetch(url);
	return response.ok ? ((await response.json()) as SourceMap) : null;
}

function StackView({ row }: { row: TraceRow }) {
	const [readable, setReadable] = useState<string | null>(null);
	const [reading, setReading] = useState(false);
	const stack = row.stack ?? "";
	return (
		<div className="admin-trace__stack">
			<div className="admin-trace__stack-head">
				<b>{readable ? "Stack, from the source" : "Stack"}</b>
				{row.kind === "web" && !readable ? (
					<button
						className="rn-btn rn-btn--sm"
						disabled={reading}
						onClick={() => {
							setReading(true);
							readableStack(stack, window.location.origin, loadMap)
								.then(setReadable)
								.finally(() => setReading(false));
						}}
						type="button"
					>
						{reading ? "Reading maps" : "Readable stack"}
					</button>
				) : null}
			</div>
			<pre>{readable ?? stack}</pre>
		</div>
	);
}

function RowDetail({
	onSearch,
	row,
}: {
	onSearch: (q: string) => void;
	row: TraceRow;
}) {
	const ids: [string, string | undefined][] = [
		["Steam", row.steamId],
		["Report", row.reportId],
		["Error", row.errorId],
		["Match", row.matchId],
		["Request", row.requestId],
	];
	const at = Date.parse(row.at);
	return (
		<div className="admin-trace__detail">
			<dl className="admin-trace__ids">
				{ids.map(([label, id]) =>
					id ? (
						<div key={label}>
							<dt>{label}</dt>
							<dd>
								<IdLink id={id} onSearch={onSearch} />
							</dd>
						</div>
					) : null
				)}
				{row.requestIds?.length ? (
					<div>
						<dt>Calls</dt>
						<dd>
							{row.requestIds.map((id) => (
								<IdLink id={id} key={id} onSearch={onSearch} />
							))}
						</dd>
					</div>
				) : null}
				{row.build?.commit ? (
					<div>
						<dt>Commit</dt>
						<dd>{row.build.commit.slice(0, 12)}</dd>
					</div>
				) : null}
				{row.userId ? (
					<div>
						<dt>Account</dt>
						<dd>{row.userId}</dd>
					</div>
				) : null}
			</dl>
			{row.stack ? <StackView row={row} /> : null}
			{row.breadcrumbs?.length ? (
				<ol className="admin-trace__crumbs">
					{row.breadcrumbs.map((crumb) => (
						<li key={`${crumb.at}-${crumb.text}`}>
							<span>{Math.round((crumb.at - at) / 1000)}s</span>
							<b>{crumb.type}</b>
							{crumb.text}
						</li>
					))}
				</ol>
			) : null}
			{row.data || row.client ? (
				<pre className="admin-trace__data">
					{JSON.stringify({ ...row.data, client: row.client }, null, 2)}
				</pre>
			) : null}
		</div>
	);
}

export function TraceRows({
	onSearch,
	rows,
}: {
	onSearch: (q: string) => void;
	rows: TraceRow[];
}) {
	const zone = useTimeZone();
	// 25 lines at a time; a new search starts from the top again.
	const [shown, setShown] = useState(TRACE_STEP);
	// biome-ignore lint/correctness/useExhaustiveDependencies: a new list is a new search
	useEffect(() => setShown(TRACE_STEP), [rows]);
	if (rows.length === 0) {
		return (
			<p className="admin-trace__empty">
				Nothing in the trace store for this search.
			</p>
		);
	}
	const left = rows.length - shown;
	return (
		<>
			<ol className="admin-trace__rows">
				{rows.slice(0, shown).map((row) => (
					<li data-level={row.level} key={row.id}>
						<details>
							<summary>
								<time dateTime={row.at}>
									{zoneWords(row.at, TIME, zone, "en-GB")}
								</time>
								<span className="admin-trace__kind">
									{KIND_LABEL[row.kind]}
								</span>
								<span className="admin-trace__line">
									{row.level === "info" ? null : (
										<b className="admin-trace__level">
											{row.level === "error" ? "Error" : "Warning"}
										</b>
									)}
									{headline(row)}
								</span>
								<span className="admin-trace__place">{place(row)}</span>
							</summary>
							<RowDetail onSearch={onSearch} row={row} />
						</details>
					</li>
				))}
			</ol>
			{left > 0 ? (
				<p className="admin-trace__more">
					<button
						className="rn-btn rn-btn--sm"
						data-testid="trace-more"
						onClick={() => setShown(shown + TRACE_STEP)}
						type="button"
					>
						Show {Math.min(TRACE_STEP, left)} more
					</button>
					<span>
						{shown} of {rows.length} shown
					</span>
				</p>
			) : null}
		</>
	);
}
