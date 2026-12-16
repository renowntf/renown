"use client";

// The control room's Trace section: what happened behind a player's report,
// from the trace store (GET /api/renown/admin/trace). Search by a Steam id
// (one player's errors, matches, rewards and reports), a report id, an error
// id, a match id or a request id; a report or an error brings the API calls
// and the match it names. The search lives in the address (?q=, with
// ?tk= kinds, ?tl= level, ?td= days), so Back and Forward and a shared link
// bring the same list.

import { env } from "@renown/env/web";
import { type FormEvent, useCallback, useEffect, useState } from "react";

import { TfDropdown } from "@/components/portal/tf-dropdown";
import { SkelLines } from "@/components/skeleton-bars";

import {
	TRACE_KINDS,
	type TraceKind,
	type TraceRow,
	TraceRows,
	TraceSummary,
} from "./admin-trace-rows";
import { LoadFailed } from "./admin-wait";

import "../../styles/admin-trace.css";

type Level = "any" | "error" | "warn";
type Days = "1" | "7" | "30";

interface Search {
	days: Days;
	kinds: TraceKind[];
	level: Level;
	q: string;
}

const LEVELS: readonly { label: string; value: Level }[] = [
	{ label: "Any level", value: "any" },
	{ label: "Errors", value: "error" },
	{ label: "Errors and warnings", value: "warn" },
];

const DAYS: readonly { label: string; value: Days }[] = [
	{ label: "Last day", value: "1" },
	{ label: "Last 7 days", value: "7" },
	{ label: "Last 30 days", value: "30" },
];

function searchOfAddress(): Search {
	const params = new URLSearchParams(window.location.search);
	const days = params.get("td");
	const level = params.get("tl");
	return {
		days: days === "1" || days === "30" ? days : "7",
		kinds: (params.get("tk") ?? "")
			.split(",")
			.filter((kind): kind is TraceKind =>
				TRACE_KINDS.some((known) => known.value === kind)
			),
		level: level === "error" || level === "warn" ? level : "any",
		// ?trace= is what a link from before the portal carries.
		q: params.get("q") ?? params.get("trace") ?? "",
	};
}

function addressOf(search: Search): string {
	const params = new URLSearchParams(window.location.search);
	const set = (key: string, value: string | null) =>
		value ? params.set(key, value) : params.delete(key);
	set("q", search.q.trim() || null);
	set("trace", null);
	set("tk", search.kinds.join(",") || null);
	set("tl", search.level === "any" ? null : search.level);
	set("td", search.days === "7" ? null : search.days);
	const query = params.toString();
	return `${window.location.pathname}${query ? `?${query}` : ""}`;
}

async function loadTrace(search: Search, signal: AbortSignal) {
	const url = new URL("/api/renown/admin/trace", env.NEXT_PUBLIC_SERVER_URL);
	if (search.q.trim()) {
		url.searchParams.set("q", search.q.trim());
	}
	if (search.kinds.length) {
		url.searchParams.set("kind", search.kinds.join(","));
	}
	if (search.level === "error") {
		url.searchParams.set("level", "error");
	}
	url.searchParams.set("days", search.days);
	const response = await fetch(url, { credentials: "include", signal });
	const body = (await response.json().catch(() => null)) as {
		error?: string;
		events?: TraceRow[];
	} | null;
	if (!(response.ok && Array.isArray(body?.events))) {
		throw new Error(
			body?.error ?? `The trace store answered ${response.status}`
		);
	}
	return body.events;
}

export function AdminTrace() {
	const [search, setSearch] = useState<Search | null>(null);
	const [draft, setDraft] = useState("");
	const [rows, setRows] = useState<TraceRow[] | null>(null);
	const [problem, setProblem] = useState<string | null>(null);
	const [loading, setLoading] = useState(false);

	// The address is the search: read it now and on Back and Forward.
	useEffect(() => {
		const read = () => {
			const next = searchOfAddress();
			setSearch(next);
			setDraft(next.q);
		};
		read();
		window.addEventListener("popstate", read);
		return () => window.removeEventListener("popstate", read);
	}, []);

	useEffect(() => {
		if (!search) {
			return;
		}
		const controller = new AbortController();
		setLoading(true);
		setProblem(null);
		loadTrace(search, controller.signal)
			.then((events) => {
				// "Errors and warnings" is every level above info.
				setRows(
					search.level === "warn"
						? events.filter((row) => row.level !== "info")
						: events
				);
			})
			.catch((error: unknown) => {
				if (!controller.signal.aborted) {
					setRows(null);
					setProblem(error instanceof Error ? error.message : String(error));
				}
			})
			.finally(() => {
				if (!controller.signal.aborted) {
					setLoading(false);
				}
			});
		return () => controller.abort();
	}, [search]);

	const go = useCallback((next: Search) => {
		window.history.pushState(window.history.state, "", addressOf(next));
		setSearch(next);
		setDraft(next.q);
	}, []);

	if (!search) {
		return null;
	}

	function submit(event: FormEvent) {
		event.preventDefault();
		if (search) {
			go({ ...search, q: draft.trim() });
		}
	}

	function toggleKind(kind: TraceKind) {
		if (!search) {
			return;
		}
		// None picked shows every kind; unpicking the last shows every kind.
		const shown = search.kinds.length
			? search.kinds
			: TRACE_KINDS.map((known) => known.value);
		const next = shown.includes(kind)
			? shown.filter((known) => known !== kind)
			: [...shown, kind];
		go({ ...search, kinds: next.length === TRACE_KINDS.length ? [] : next });
	}

	return (
		<section
			aria-labelledby="admin-trace-title"
			className="rn-panel admin-section admin-trace"
		>
			<div className="admin-section__heading">
				<div>
					<h2 id="admin-trace-title">Trace</h2>
				</div>
				<span>
					{loading ? "Searching" : rows ? `${rows.length} events` : null}
				</span>
			</div>
			<p className="admin-section__note">
				Site errors, API errors, game server events and logs, and reports, kept
				30 days. Search by Steam id, report id (R-), error id (E-), match id
				(the run id: map and start time) or request id; leave it empty for the
				newest.
			</p>
			<form
				aria-label="Search the trace"
				className="admin-trace__search"
				onSubmit={submit}
			>
				<label>
					Search
					<input
						autoComplete="off"
						className="rn-input"
						name="q"
						onChange={(event) => setDraft(event.target.value)}
						placeholder="7656119…, R-…, E-…, mvm_map-17… or a request id"
						spellCheck={false}
						type="search"
						value={draft}
					/>
				</label>
				<TfDropdown
					label="Level"
					onChange={(level) => go({ ...search, level })}
					options={LEVELS}
					size="sm"
					value={search.level}
				/>
				<TfDropdown
					label="Within"
					onChange={(days) => go({ ...search, days })}
					options={DAYS}
					size="sm"
					value={search.days}
				/>
				<button className="rn-btn rn-btn--blu" type="submit">
					Search
				</button>
			</form>
			<fieldset className="admin-trace__kinds">
				<legend>Show</legend>
				{TRACE_KINDS.map((kind) => (
					<label key={kind.value}>
						<input
							checked={
								search.kinds.length === 0 || search.kinds.includes(kind.value)
							}
							onChange={() => toggleKind(kind.value)}
							type="checkbox"
						/>
						{kind.label}
					</label>
				))}
			</fieldset>
			{problem ? (
				<LoadFailed
					onRetry={() => setSearch({ ...search })}
					text={`${problem.replace(/\.$/, "")}. Try again.`}
				/>
			) : null}
			{loading && !rows ? (
				<SkelLines
					height={30}
					label="Loading"
					widths={["100%", "100%", "100%", "100%"]}
				/>
			) : null}
			{rows ? <TraceSummary rows={rows} /> : null}
			{rows ? (
				<TraceRows onSearch={(q) => go({ ...search, q })} rows={rows} />
			) : null}
		</section>
	);
}
