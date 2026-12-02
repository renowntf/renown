"use client";

// Stats: the public records. Find a merc, read the leaderboards, see the
// latest runs; or the time trials, at /stats#records. The time trials are
// the Records hub (records-view.tsx); on a phone this tab is the way in.

import type { LeaderboardSnapshot, PortalSnapshot } from "@renown/game-data";
import { findMapById } from "@renown/game-data";
import { type ReactNode, useEffect, useState } from "react";

import { playerFacing } from "../playlist-data";
import {
	EmptyState,
	formatDuration,
	formatNumber,
	Rule,
	Stars,
} from "./shared";

export const RECORDS_HASH = "#records";
export const ACHIEVEMENTS_HASH = "#achievements";

type StatsPage = "achievements" | "boards" | "records";

const PAGE_HASH: Record<StatsPage, string> = {
	achievements: ACHIEVEMENTS_HASH,
	boards: "",
	records: RECORDS_HASH,
};

type Scope = keyof LeaderboardSnapshot;

const SCOPES: readonly { id: Scope; label: string }[] = [
	{ id: "season", label: "Season" },
	{ id: "career", label: "Career level" },
	{ id: "mission", label: "Fastest Mission" },
	{ id: "wave", label: "Deepest Expedition" },
];

export function StatsView({
	achievements,
	records,
	snapshot,
}: {
	/** Your achievements, shown under "Achievements". */
	achievements: ReactNode;
	/** The Records hub, shown under "Time trials". */
	records: ReactNode;
	snapshot: PortalSnapshot;
}) {
	const [page, setPage] = useState<StatsPage>("boards");
	// A link to /stats#records opens the time trials.
	useEffect(() => {
		const fromHash = () => {
			const { hash } = window.location;
			if (hash === RECORDS_HASH) {
				setPage("records");
			} else if (hash === ACHIEVEMENTS_HASH) {
				setPage("achievements");
			} else {
				setPage("boards");
			}
		};
		fromHash();
		window.addEventListener("hashchange", fromHash);
		return () => window.removeEventListener("hashchange", fromHash);
	}, []);
	function openPage(next: StatsPage) {
		setPage(next);
		const url = `${window.location.pathname}${window.location.search}${PAGE_HASH[next]}`;
		window.history.replaceState(null, "", url);
	}

	return (
		<div className="rn-view">
			<div aria-label="Stats" className="it-switch" role="tablist">
				<button
					aria-selected={page === "boards"}
					className={page === "boards" ? "is-on" : ""}
					onClick={() => openPage("boards")}
					role="tab"
					type="button"
				>
					Leaderboards
				</button>
				<button
					aria-selected={page === "records"}
					className={page === "records" ? "is-on" : ""}
					data-sound="tab"
					onClick={() => openPage("records")}
					role="tab"
					type="button"
				>
					Time trials
				</button>
				<button
					aria-selected={page === "achievements"}
					className={page === "achievements" ? "is-on" : ""}
					data-sound="tab"
					onClick={() => openPage("achievements")}
					role="tab"
					type="button"
				>
					Achievements
				</button>
			</div>
			{page === "records" ? records : null}
			{page === "achievements" ? achievements : null}
			{page === "boards" ? <Boards snapshot={snapshot} /> : null}
		</div>
	);
}

function Boards({ snapshot }: { snapshot: PortalSnapshot }) {
	const [scope, setScope] = useState<Scope>("season");
	const [query, setQuery] = useState("");
	const search = query.trim().toLowerCase();

	// A search looks through every board; otherwise show the chosen one.
	const rows = (
		search
			? SCOPES.flatMap((entry) =>
					snapshot.leaderboards[entry.id].map((row) => ({
						row,
						scope: entry,
					}))
				).filter(({ row }) => row.displayName.toLowerCase().includes(search))
			: snapshot.leaderboards[scope].map((row) => ({
					row,
					scope: SCOPES.find((entry) => entry.id === scope) ?? SCOPES[0],
				}))
	).slice(0, 20);
	const mercs = snapshot.activity.reduce(
		(count, server) => count + Math.max(0, server.players),
		0
	);
	const liveServers = snapshot.activity.filter(
		(server) => server.status === "live"
	).length;

	return (
		<>
			<div className="sv-cols">
				<section
					aria-label="Leaderboards"
					className="sv-board"
					data-testid="global-stats-finder"
				>
					<Rule note={search ? "Every board" : undefined}>Leaderboards</Rule>
					<div className="sv-bar">
						<div aria-label="Boards" className="rn-picks" role="tablist">
							{SCOPES.map((entry) => (
								<button
									aria-selected={!search && entry.id === scope}
									className={!search && entry.id === scope ? "is-on" : ""}
									key={entry.id}
									onClick={() => {
										setScope(entry.id);
										setQuery("");
									}}
									role="tab"
									type="button"
								>
									{entry.label}
								</button>
							))}
						</div>
						<input
							aria-label="Find a merc by name"
							autoComplete="off"
							className="rn-input"
							id="global-player-search"
							name="global-player-search"
							onChange={(event) => setQuery(event.target.value)}
							placeholder="Find a merc"
							type="search"
							value={query}
						/>
					</div>
					{rows.length > 0 ? (
						<ol aria-live="polite" className="rn-rows">
							{rows.map(({ row, scope: board }) => (
								<li
									className="rn-row"
									key={`${board?.id}-${row.rank}-${row.displayName}`}
								>
									<span className="rn-row__pos" data-rank={row.rank}>
										{row.rank}
									</span>
									<span className="rn-row__name">
										{row.displayName}
										{search ? <small>{board?.label}</small> : null}
									</span>
									<span className="rn-row__value">
										{board?.id === "mission"
											? formatDuration(row.value)
											: formatNumber(row.value)}
										<small>
											{board?.id === "mission" ? "clear" : row.unit}
										</small>
									</span>
								</li>
							))}
						</ol>
					) : (
						<EmptyState
							title={search ? "No merc by that name" : "This board is empty"}
						/>
					)}
				</section>

				<div className="sv-side">
					<section aria-label="Right now">
						<Rule>Right now</Rule>
						<dl className="rn-panel sv-now" data-testid="public-info-panel">
							<div>
								<dt>Mercs in the field</dt>
								<dd>{mercs > 0 ? formatNumber(mercs) : "None"}</dd>
							</div>
							<div>
								<dt>Servers up</dt>
								<dd>{liveServers > 0 ? liveServers : "None"}</dd>
							</div>
							<div>
								<dt>Missions this week</dt>
								<dd>{snapshot.weeklyMissions.length}</dd>
							</div>
						</dl>
					</section>

					<section aria-label="Latest runs" data-testid="recent-matches-panel">
						<Rule>Latest runs</Rule>
						{snapshot.recentRuns.length > 0 ? (
							<ul className="rn-rows">
								{snapshot.recentRuns.slice(0, 8).map((run) => (
									<li className="rn-row sv-run" key={run.id}>
										<span
											className={`rn-tag ${run.completed ? "rn-tag--red" : ""}`}
										>
											{run.completed ? "Clear" : "Run"}
										</span>
										<span className="rn-row__name">
											{run.displayName}
											<small>
												{playerFacing(run.mission)} ·{" "}
												{findMapById(run.mapId)?.label ??
													playerFacing(run.mapId)}
											</small>
										</span>
										<span className="rn-row__value">
											<Stars stars={run.stars} />
											<small>
												Wave {run.wave} · {formatDuration(run.durationSeconds)}
											</small>
										</span>
									</li>
								))}
							</ul>
						) : (
							<EmptyState title="No runs on record yet" />
						)}
					</section>
				</div>
			</div>
		</>
	);
}
