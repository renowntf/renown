"use client";

// Stats: the public records. Find a merc, read the leaderboards, see the
// latest runs; or the time trials, at /stats#records. The time trials are
// the Records hub (records-view.tsx); on a phone this tab is the way in.

import type { LeaderboardSnapshot, PortalSnapshot } from "@renown/game-data";
import { DEFAULT_PROFILE, findMapById } from "@renown/game-data";
import { type ReactNode, useEffect, useState } from "react";

import { playerFacing } from "../playlist-data";
import {
	LevelBoardPanel,
	LevelBoardPicks,
	useLevelBoardRoute,
} from "./level-boards";
import { MapLink } from "./map-link";
import { Podium, type PodiumPlace } from "./podium";
import { usePickRow } from "./stats-pick-row";
import {
	EmptyState,
	formatDuration,
	formatNumber,
	Rule,
	Stars,
} from "./shared";

export const RECORDS_HASH = "#records";
export const ACHIEVEMENTS_HASH = "#achievements";
export const CLASSES_HASH = "#classes";
export const MAPS_HASH = "#maps";

type StatsPage = "achievements" | "boards" | "classes" | "maps" | "records";

const PAGE_HASH: Record<StatsPage, string> = {
	achievements: ACHIEVEMENTS_HASH,
	boards: "",
	classes: CLASSES_HASH,
	maps: MAPS_HASH,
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
	classes,
	maps,
	records,
	snapshot,
}: {
	/** Your achievements, shown under "Achievements". */
	achievements: ReactNode;
	/** Your class and weapon levels, under "Classes and weapons". */
	classes?: ReactNode;
	/** The wall of every map, under "Maps": the way in to each map's profile. */
	maps: ReactNode;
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
			} else if (hash === CLASSES_HASH) {
				setPage("classes");
			} else if (hash === MAPS_HASH) {
				setPage("maps");
			} else {
				setPage("boards");
			}
		};
		fromHash();
		window.addEventListener("hashchange", fromHash);
		// A board link on Classes and weapons opens its board in place.
		window.addEventListener("popstate", fromHash);
		return () => {
			window.removeEventListener("hashchange", fromHash);
			window.removeEventListener("popstate", fromHash);
		};
	}, []);
	function openPage(next: StatsPage) {
		setPage(next);
		const url = `${window.location.pathname}${window.location.search}${PAGE_HASH[next]}`;
		window.history.replaceState(null, "", url);
	}

	// The sub-tabs head the page, under any notice, as on every screen.
	const tabs = (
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
				aria-selected={page === "maps"}
				className={page === "maps" ? "is-on" : ""}
				data-sound="tab"
				onClick={() => openPage("maps")}
				role="tab"
				type="button"
			>
				Maps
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
			{classes ? (
				<button
					aria-selected={page === "classes"}
					className={page === "classes" ? "is-on" : ""}
					data-sound="tab"
					onClick={() => openPage("classes")}
					role="tab"
					type="button"
				>
					Classes and weapons
				</button>
			) : null}
		</div>
	);

	return (
		<div className="rn-view">
			{tabs}
			{page === "records" ? records : null}
			{page === "maps" ? maps : null}
			{page === "achievements" ? achievements : null}
			{page === "classes" ? classes : null}
			{page === "boards" ? <Boards snapshot={snapshot} /> : null}
		</div>
	);
}

function Boards({ snapshot }: { snapshot: PortalSnapshot }) {
	const [scope, setScope] = useState<Scope>("season");
	const [query, setQuery] = useState("");
	const search = query.trim().toLowerCase();
	// A level board (class, weapon...) when one is open: level-boards.tsx.
	const [level, setLevel] = useLevelBoardRoute();
	const levelOpen = level !== null && !search;

	// A search looks through every board; otherwise show the chosen one, its
	// top three on the podium and the list carrying on from fourth.
	const chosen = SCOPES.find((entry) => entry.id === scope) ?? SCOPES[0];
	const board = levelOpen ? [] : snapshot.leaderboards[scope];
	const podium = search ? [] : board.slice(0, 3);
	const rows = (
		search
			? SCOPES.flatMap((entry) =>
					snapshot.leaderboards[entry.id].map((row) => ({
						row,
						scope: entry,
					}))
				).filter(({ row }) => row.displayName.toLowerCase().includes(search))
			: board.slice(3).map((row) => ({
					row,
					scope: chosen,
				}))
	).slice(0, search ? 20 : 17);
	// The board has no Steam ids, so the signed-in merc is found by name.
	const myName =
		snapshot.profile.displayName !== DEFAULT_PROFILE.displayName
			? snapshot.profile.displayName.trim().toLowerCase()
			: "";
	const places: PodiumPlace[] = podium.map((row) => {
		const map = row.mapId
			? (findMapById(row.mapId)?.label ?? playerFacing(row.mapId))
			: "";
		return {
			classId: row.classId ?? undefined,
			detail: map || undefined,
			key: `${scope}-${row.rank}-${row.displayName}`,
			name: row.displayName,
			plainName: row.displayName,
			steamId: row.steamId ?? undefined,
			unit: scope === "mission" ? "clear" : row.unit,
			value:
				scope === "mission"
					? formatDuration(row.value)
					: formatNumber(row.value),
			you: myName !== "" && row.displayName.trim().toLowerCase() === myName,
		};
	});
	const mercs = snapshot.activity.reduce(
		(count, server) => count + Math.max(0, server.players),
		0
	);
	const liveServers = snapshot.activity.filter(
		(server) => server.status === "live"
	).length;
	// The picker row scrolls sideways when the boards do not fit beside the
	// search, keeping the open one in view.
	const openBoard = search ? "" : levelOpen ? "level" : scope;
	const pickRow = usePickRow(openBoard);
	// Your own place on the open board, pinned under the ranks when you are on it.
	const mine =
		myName && !search && !levelOpen
			? board.find((row) => row.displayName.trim().toLowerCase() === myName)
			: undefined;

	return (
		<>
			<div className="sv-cols sv-fixed">
				<section
					aria-label="Leaderboards"
					className="sv-board"
					data-testid="global-stats-finder"
				>
					<Rule note={search ? "Every board" : undefined}>Leaderboards</Rule>
					<div className="sv-bar">
						<div
							aria-label="Boards"
							className="rn-picks"
							ref={pickRow}
							role="tablist"
						>
							{SCOPES.map((entry) => (
								<button
									aria-selected={!(search || levelOpen) && entry.id === scope}
									className={
										!(search || levelOpen) && entry.id === scope ? "is-on" : ""
									}
									key={entry.id}
									onClick={() => {
										setScope(entry.id);
										setLevel(null);
										setQuery("");
									}}
									role="tab"
									type="button"
								>
									{entry.label}
								</button>
							))}
							<LevelBoardPicks
								onPick={(next) => {
									setLevel(next);
									setQuery("");
								}}
								route={search ? null : level}
							/>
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
					<div className="sv-board__body">
						{places.length > 0 ? (
							<Podium
								entries={places}
								key={scope}
								openLabel="Climb the board to take it"
							/>
						) : null}
						{rows.length > 0 ? (
							<ol
								aria-live="polite"
								className="rn-rows"
								start={search ? undefined : rows[0]?.row.rank}
							>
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
						) : null}
						{level && levelOpen ? (
							<LevelBoardPanel
								myName={myName}
								onRoute={setLevel}
								route={level}
							/>
						) : null}
						{mine ? (
							<div className="sv-mine">
								<span className="sv-mine__tag">You</span>
								<div className="rn-row">
									<span className="rn-row__pos" data-rank={mine.rank}>
										{mine.rank}
									</span>
									<span className="rn-row__name">{mine.displayName}</span>
									<span className="rn-row__value">
										{scope === "mission"
											? formatDuration(mine.value)
											: formatNumber(mine.value)}
										<small>{scope === "mission" ? "clear" : mine.unit}</small>
									</span>
								</div>
							</div>
						) : null}
						{rows.length === 0 && places.length === 0 && !levelOpen ? (
							<EmptyState
								title={search ? "No merc by that name" : "This board is empty"}
							/>
						) : null}
					</div>
				</section>

				<div className="sv-side">
					<section aria-label="Right now" className="sv-live">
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

					<section
						aria-label="Latest runs"
						className="sv-latest"
						data-testid="recent-matches-panel"
					>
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
												<MapLink
													fallback={playerFacing(run.mapId)}
													mapId={run.mapId}
												/>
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
