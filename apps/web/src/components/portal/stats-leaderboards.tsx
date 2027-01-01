"use client";

// Stats > Leaderboards: the four leaderboards (season, career level, fastest
// mission, deepest expedition) and the level boards, one picked at a time,
// its top three on the podium and the list carrying on from fourth; Right
// now and the latest runs beside them (stats-side.tsx).
//
// Every board is a board (board-gate.tsx): the picker lists only the boards
// with rows, a board asked for with none opens the first that has some, and
// with one board left the picker gives way to its name. With no board at all
// the section is left out. The region picker (region-filter.tsx) narrows every
// board to one region's mercs; the picker keeps the boards everyone has. The
// address names the open board, so a refresh, Back and a shared link keep it.

import {
	findMapById,
	type LeaderboardEntry,
	type LeaderboardSnapshot,
	type PortalSnapshot,
	pickerShown,
	pickShown,
} from "@renown/game-data";
import { useBackState } from "@renown/ui/hooks/use-back";
import { type ChangeEvent, useCallback, useContext } from "react";

import { useBoardsShown } from "../board-gate";
import {
	LEVEL_BOARD_CHOICES,
	type LevelBoardRoute,
} from "../level-boards-view";
import { playerFacing } from "../playlist-data";
import { useRegionLeaderboards } from "../use-region-leaderboards";
import { noRowsWords } from "./leaderboard-words";
import {
	LevelBoardPanel,
	LevelBoardPicks,
	type LevelChoices,
	useLevelChoices,
	useOpenBoard,
} from "./level-boards";
import { Podium, type PodiumPlace } from "./podium";
import { RecordsRegion, RegionEmpty, RegionPicker } from "./region-filter";
import { EmptyState, formatDuration, formatNumber, Rule } from "./shared";
import { usePickRow } from "./stats-pick-row";
import { StatsSide } from "./stats-side";
import { usePodiumCodeAhead } from "./use-podium-stage";

import "../../styles/stats-screen.css";

type Scope = keyof LeaderboardSnapshot;

interface ScopeEntry {
	id: Scope;
	label: string;
}

const SCOPES: readonly ScopeEntry[] = [
	{ id: "season", label: "Season" },
	{ id: "career", label: "Career level" },
	{ id: "mission", label: "Fastest Mission" },
	{ id: "wave", label: "Deepest Expedition" },
];

const LABELS = Object.fromEntries(
	SCOPES.map((entry) => [entry.id, entry.label])
) as Record<Scope, string>;

/** The leaderboards with rows, in the picker's order. */
export function useLeaderboardScopes(
	snapshot: Pick<PortalSnapshot, "leaderboards">
): Scope[] {
	const shown = useBoardsShown();
	return SCOPES.filter((entry) =>
		shown("leaderboards", snapshot.leaderboards[entry.id])
	).map((entry) => entry.id);
}

function scoreOf(scope: Scope, value: number): string {
	return scope === "mission" ? formatDuration(value) : formatNumber(value);
}

function unitOf(scope: Scope, unit: string): string {
	return scope === "mission" ? "clear" : unit;
}

/** Names are not unique, so a row without a Steam id is nobody's own. */
function isMe(row: LeaderboardEntry, mySteamId: string | null): boolean {
	return mySteamId !== null && row.steamId === mySteamId;
}

/** The level board on show: the one asked for while it has rows, else the
 *  first that has, when no leaderboard has any. */
function shownLevel(
	asked: LevelBoardRoute | null,
	levels: LevelChoices,
	scopes: readonly Scope[]
): LevelBoardRoute | null {
	if (asked && levels.open.includes(asked.scope)) {
		return asked;
	}
	return scopes.length === 0 ? levels.first : null;
}

/** The board the picker row keeps in view: none while searching. */
function openBoardOf(search: string, levelOpen: boolean, scope: Scope): string {
	if (search) {
		return "";
	}
	return levelOpen ? "level" : scope;
}

/** The heading's note: a search spans every board, and with one board left
 *  its name stands in the heading in place of a picker. */
function noteOf(
	search: string,
	picker: boolean,
	level: LevelBoardRoute | null,
	chosen: ScopeEntry
): string | undefined {
	if (search) {
		return "Every board";
	}
	if (picker) {
		return;
	}
	if (level) {
		return LEVEL_BOARD_CHOICES.find((choice) => choice.id === level.scope)
			?.label;
	}
	return chosen.label;
}

export function StatsBoards({
	mySteamId,
	snapshot,
}: {
	/** The signed-in merc, to mark their row; null for a guest. */
	mySteamId: string | null;
	snapshot: PortalSnapshot;
}) {
	usePodiumCodeAhead();
	return (
		<div className="sv-cols sv-fixed">
			<Leaderboards mySteamId={mySteamId} snapshot={snapshot} />
			<StatsSide snapshot={snapshot} />
		</div>
	);
}

/** One row of a board, or of a search over every board. */
interface FoundRow {
	from: ScopeEntry;
	row: LeaderboardEntry;
}

/** A search: every board with rows; else the chosen board from fourth on. */
function rowsOf(
	boards: Partial<LeaderboardSnapshot>,
	scopes: readonly Scope[],
	chosen: ScopeEntry,
	search: string,
	board: readonly LeaderboardEntry[]
): FoundRow[] {
	if (!search) {
		return board.slice(3, 20).map((row) => ({ from: chosen, row }));
	}
	return SCOPES.filter((entry) => scopes.includes(entry.id))
		.flatMap((entry) =>
			(boards[entry.id] ?? []).map((row) => ({ from: entry, row }))
		)
		.filter(({ row }) => row.displayName.toLowerCase().includes(search))
		.slice(0, 20);
}

/** The map a record was set on; a board over every map calls its map
 *  "global": no map to name. */
function mapOf(row: LeaderboardEntry): string {
	return row.mapId && row.mapId !== "global"
		? (findMapById(row.mapId)?.label ?? playerFacing(row.mapId))
		: "";
}

function placesOf(
	scope: Scope,
	podium: readonly LeaderboardEntry[],
	mySteamId: string | null
): PodiumPlace[] {
	return podium.map((row) => {
		return {
			classId: row.classId ?? undefined,
			detail: mapOf(row) || undefined,
			key: `${scope}-${row.rank}-${row.displayName}`,
			name: row.displayName,
			plainName: row.displayName,
			steamId: row.steamId ?? undefined,
			unit: unitOf(scope, row.unit),
			value: scoreOf(scope, row.value),
			you: isMe(row, mySteamId),
		};
	});
}

function Leaderboards({
	mySteamId,
	snapshot,
}: {
	mySteamId: string | null;
	snapshot: PortalSnapshot;
}) {
	const [query, setQuery] = useBackState("boards:query", "");
	const scopes = useLeaderboardScopes(snapshot);
	const region = useContext(RecordsRegion);
	const regional = useRegionLeaderboards(region);
	const boards = region ? regional.boards : snapshot.leaderboards;
	// The search reads the leaderboards' rows: with none there is no search.
	const searchable = scopes.length > 0;
	const search = searchable ? query.trim().toLowerCase() : "";
	const levels = useLevelChoices();
	const { level: asked, scope: picked, setLevel, setScope } = useOpenBoard();
	const level = shownLevel(asked, levels, scopes);
	const levelOpen = level !== null && !search;
	const scope = pickShown(scopes, picked) ?? "season";
	// The picker row scrolls sideways when the boards do not fit beside the
	// search, keeping the open one in view.
	const pickRow = usePickRow(openBoardOf(search, levelOpen, scope));
	const pickScope = useCallback(
		(next: Scope) => {
			setScope(next);
			setQuery("");
		},
		[setScope]
	);
	const pickLevel = useCallback(
		(next: LevelBoardRoute) => {
			setLevel(next);
			setQuery("");
		},
		[setLevel]
	);
	const typeQuery = useCallback(
		(event: ChangeEvent<HTMLInputElement>) => setQuery(event.target.value),
		[]
	);
	const options = [...scopes, ...levels.open];
	if (options.length === 0) {
		return null;
	}

	const chosen: ScopeEntry = { id: scope, label: LABELS[scope] };
	const board = levelOpen ? [] : (boards[scope] ?? []);
	const rows = rowsOf(boards, scopes, chosen, search, board);
	const places = placesOf(scope, search ? [] : board.slice(0, 3), mySteamId);
	// Your own place on the open board, pinned under the ranks when you are on it.
	const mine =
		search || levelOpen ? undefined : board.find((row) => isMe(row, mySteamId));
	const picker = pickerShown(options);
	const note = noteOf(search, picker, levelOpen ? level : null, chosen);
	const words = noRowsWords({
		board: levelOpen ? [] : boards[scope],
		found: rows.length,
		search,
		status: regional.status,
	});

	return (
		<section
			aria-label="Leaderboards"
			className="sv-board"
			data-testid="global-stats-finder"
		>
			<Rule note={note}>Leaderboards</Rule>
			<div className="sv-bar">
				{picker ? (
					<div
						aria-label="Boards"
						className="rn-picks"
						ref={pickRow}
						role="tablist"
					>
						<ScopePicks
							current={search || levelOpen ? null : scope}
							onPick={pickScope}
							scopes={scopes}
						/>
						<LevelBoardPicks
							choices={levels}
							onPick={pickLevel}
							route={search ? null : level}
						/>
					</div>
				) : null}
				<RegionPicker />
				{searchable ? (
					<input
						aria-label="Find a merc by name"
						autoComplete="off"
						className="rn-input"
						id="global-player-search"
						name="global-player-search"
						onChange={typeQuery}
						placeholder="Find a merc"
						type="search"
						value={query}
					/>
				) : null}
			</div>
			<div className="sv-board__body">
				<Podium entries={places} key={scope} />
				<BoardRows rows={rows} search={search} />
				{region && !search && !levelOpen && boards[scope]?.length === 0 ? (
					<RegionEmpty region={region} />
				) : null}
				{level && levelOpen ? (
					<LevelBoardPanel
						choices={levels}
						mySteamId={mySteamId}
						onRoute={setLevel}
						route={level}
					/>
				) : null}
				{mine ? <MineRow row={mine} scope={scope} /> : null}
				{words ? (
					<EmptyState title={words.title}>
						{regional.status === "failed" ? (
							<button
								className="rn-btn rn-btn--sm"
								onClick={regional.retry}
								type="button"
							>
								Try again
							</button>
						) : (
							words.detail
						)}
					</EmptyState>
				) : null}
			</div>
		</section>
	);
}

/** The leaderboards with rows, as picks. */
function ScopePicks({
	current,
	onPick,
	scopes,
}: {
	current: Scope | null;
	onPick: (scope: Scope) => void;
	scopes: readonly Scope[];
}) {
	return SCOPES.filter((entry) => scopes.includes(entry.id)).map((entry) => (
		<button
			aria-selected={entry.id === current}
			className={entry.id === current ? "is-on" : ""}
			key={entry.id}
			onClick={() => onPick(entry.id)}
			role="tab"
			type="button"
		>
			{entry.label}
		</button>
	));
}

/** The small words under a name: the board of a search, the record's map. */
function RowNote({ parts }: { parts: readonly string[] }) {
	const words = parts.filter(Boolean).join(" · ");
	return words ? <small>{words}</small> : null;
}

function BoardRows({
	rows,
	search,
}: {
	rows: readonly FoundRow[];
	search: string;
}) {
	if (rows.length === 0) {
		return null;
	}
	return (
		<ol
			aria-live="polite"
			className="rn-rows"
			start={search ? undefined : rows[0]?.row.rank}
		>
			{rows.map(({ from, row }) => (
				<li
					className="rn-row"
					key={`${from.id}-${row.rank}-${row.displayName}`}
				>
					<span className="rn-row__pos" data-rank={row.rank}>
						{row.rank}
					</span>
					<span className="rn-row__name">
						{row.displayName}
						<RowNote parts={[search ? from.label : "", mapOf(row)]} />
					</span>
					<span className="rn-row__value">
						{scoreOf(from.id, row.value)}
						<small>{unitOf(from.id, row.unit)}</small>
					</span>
				</li>
			))}
		</ol>
	);
}

function MineRow({ row, scope }: { row: LeaderboardEntry; scope: Scope }) {
	return (
		<div className="sv-mine">
			<span className="sv-mine__tag">You</span>
			<div className="rn-row">
				<span className="rn-row__pos" data-rank={row.rank}>
					{row.rank}
				</span>
				<span className="rn-row__name">
					{row.displayName}
					<RowNote parts={[mapOf(row)]} />
				</span>
				<span className="rn-row__value">
					{scoreOf(scope, row.value)}
					<small>{unitOf(scope, row.unit)}</small>
				</span>
			</div>
		</div>
	);
}
