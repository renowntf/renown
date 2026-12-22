"use client";

// The mission board: every mission of every playlist that is on right now, on
// one board beside the field map. Sorted by mode, each playlist is a band with
// its coin, its countdown and its modifiers, and the bands follow each other
// with nothing hidden behind a tab. Any other sort lays the same postcards
// out as one list, each with the coin of its playlist. The chips above filter
// by mode, by what is still to clear and by where mercs are playing; with
// Attack on Teufort missions on, a dropdown shows only one side's (#177). In
// the mission picker a site picked on the field map filters by map as well.
// With a queue it is also the mission picker: the leader ticks the stamps the
// party queues for, the other members suggest (board-picks.tsx).

import {
	AOT_SIDE_LABELS,
	type AotSide,
	findMapById,
	type PlaylistId,
} from "@renown/game-data";
import { type ReactNode, useState } from "react";

import {
	BOARD_PREFS_KEY,
	BOARD_SORTS,
	type BoardPrefs,
	type BoardRow,
	type BoardSort,
	boardBands,
	boardSides,
	cadenceGroups,
	DEFAULT_BOARD_PREFS,
	filterRows,
	modeCounts,
	parseBoardPrefs,
	sortRows,
} from "../board-view";
import { Band, CadenceGroup } from "./mission-board-bands";
import { type BoardPicks, Card } from "./mission-board-card";
import { EmptyState, Glyph, Rule } from "./shared";
import { type DropdownOption, TfDropdown } from "./tf-dropdown";

export type { BoardPicks } from "./mission-board-card";

import "../../styles/board.css";

const SORT_OPTIONS: DropdownOption<BoardSort>[] = BOARD_SORTS.map((option) => ({
	label: option.label,
	value: option.id,
}));

// After board.css: it changes some of its rules on narrow screens.
import "../../styles/board-narrow.css";

/** The side filter's choices: every mission, then each side on the board. */
function sideOptions(
	sides: readonly AotSide[]
): DropdownOption<BoardPrefs["side"]>[] {
	return [
		{ label: "All missions", value: "all" },
		...sides.map((side) => ({ label: AOT_SIDE_LABELS[side], value: side })),
	];
}

/** The Attack on Teufort side, beside Sort by, while the board has AOT
 * missions or a side is picked. A phone opens it as a bottom drawer. */
function SideFilter({
	onChange,
	sides,
	value,
}: {
	onChange: (side: BoardPrefs["side"]) => void;
	sides: readonly AotSide[];
	value: BoardPrefs["side"];
}) {
	if (sides.length === 0) {
		return null;
	}
	return (
		<div className="ct-sort jb-side">
			<span aria-hidden="true">AOT side</span>
			<TfDropdown
				hideLabel
				label="Attack on Teufort side"
				onChange={onChange}
				options={sideOptions(sides)}
				size="sm"
				value={value}
			/>
		</div>
	);
}

function readPrefs(): BoardPrefs {
	try {
		return parseBoardPrefs(window.localStorage.getItem(BOARD_PREFS_KEY));
	} catch {
		return DEFAULT_BOARD_PREFS;
	}
}

export function MissionBoard({
	children,
	chosenId,
	map = null,
	now,
	onChoose,
	onMap,
	picks = null,
	rows,
	signedIn,
}: {
	/** Shown under the filters: the queue's picks bar, when there is one. */
	children?: ReactNode;
	chosenId: string | null;
	/** The map picked on the field map: only its missions show. */
	map?: string | null;
	now: number;
	onChoose: (entryId: string) => void;
	/** Takes the map filter off (null). */
	onMap?: (mapId: string | null) => void;
	picks?: BoardPicks | null;
	/** Every mission on now, before the filter and the sort. */
	rows: readonly BoardRow[];
	signedIn: boolean;
}) {
	const [prefs, setPrefs] = useState<BoardPrefs>(readPrefs);
	function change(patch: Partial<BoardPrefs>) {
		const next = { ...prefs, ...patch };
		setPrefs(next);
		try {
			window.localStorage.setItem(BOARD_PREFS_KEY, JSON.stringify(next));
		} catch {
			// A private window may refuse to save; the board still works.
		}
	}
	// A filter for a signed-in merc does nothing for a guest.
	const active: BoardPrefs = { ...prefs, todo: prefs.todo && signedIn };
	// Every count is of the missions on the picked map, when there is one.
	const mapRows = map
		? filterRows(rows, { live: false, map, mode: "all", todo: false })
		: rows;
	const mapLabel = map
		? (findMapById(map)?.label ?? mapRows[0]?.entry.mapLabel ?? map)
		: null;
	const counts = modeCounts(mapRows);
	const modes = [
		...new Map(rows.map((row) => [row.playlist.id, row.playlist])),
	];
	const inMode = filterRows(mapRows, {
		live: false,
		mode: active.mode,
		side: active.side,
		todo: false,
	});
	const sides = boardSides(rows, active.side);
	const todoCount = inMode.filter(
		(row) => row.clearable && !row.cleared
	).length;
	const liveCount = inMode.filter((row) => row.live > 0).length;
	const shown = sortRows(filterRows(mapRows, active), active.sort);
	const grouped = active.sort === "mode";
	const filtered =
		active.mode !== "all" ||
		active.side !== "all" ||
		active.todo ||
		active.live ||
		map !== null;

	return (
		<section
			aria-label="Missions on now"
			className="jb"
			data-testid="mission-board"
		>
			<Rule
				note={
					filtered
						? `${shown.length} of ${rows.length} missions`
						: `${rows.length} missions`
				}
			>
				On now
			</Rule>

			<div className="jb-bar">
				{/* biome-ignore lint/a11y/useSemanticElements: a fieldset cannot be a flex row of chips */}
				<div aria-label="Mode" className="rn-picks" role="group">
					<button
						aria-pressed={active.mode === "all"}
						className={active.mode === "all" ? "is-on" : ""}
						onClick={() => change({ mode: "all" })}
						type="button"
					>
						All
						<i>{mapRows.length}</i>
					</button>
					{modes.map(([id, playlist]) => (
						<button
							aria-pressed={active.mode === id}
							className={active.mode === id ? "is-on" : ""}
							data-testid={`board-mode-${id}`}
							key={id}
							onClick={() =>
								change({
									mode: active.mode === id ? "all" : (id as PlaylistId),
								})
							}
							type="button"
						>
							<Glyph name={id} />
							{playlist.label}
							<i>{counts.get(id) ?? 0}</i>
						</button>
					))}
				</div>

				{map && onMap ? (
					<button
						aria-label={`Map: ${mapLabel}. Remove the map filter`}
						className="rn-btn rn-btn--sm jb-map"
						data-testid="board-map-filter"
						onClick={() => onMap(null)}
						type="button"
					>
						Map: {mapLabel}
						<span aria-hidden="true">×</span>
					</button>
				) : null}

				<div className="jb-bar__end">
					{/* biome-ignore lint/a11y/useSemanticElements: a fieldset cannot be a flex row of chips */}
					<div aria-label="Show only" className="rn-picks" role="group">
						{signedIn ? (
							<button
								aria-pressed={active.todo}
								className={active.todo ? "is-on" : ""}
								disabled={todoCount === 0 && !active.todo}
								onClick={() => change({ todo: !prefs.todo })}
								type="button"
							>
								Not cleared
								<i>{todoCount}</i>
							</button>
						) : null}
						<button
							aria-pressed={active.live}
							className={active.live ? "is-on" : ""}
							disabled={liveCount === 0 && !active.live}
							onClick={() => change({ live: !prefs.live })}
							type="button"
						>
							Live
							<i>{liveCount}</i>
						</button>
					</div>
					<SideFilter
						onChange={(side) => change({ side })}
						sides={sides}
						value={active.side}
					/>
					<div className="ct-sort">
						<span aria-hidden="true">Sort by</span>
						<TfDropdown
							hideLabel
							label="Sort the missions"
							onChange={(sort) => change({ sort })}
							options={SORT_OPTIONS}
							size="sm"
							value={active.sort}
						/>
					</div>
				</div>
			</div>

			{children}

			{shown.length === 0 ? (
				<div className="jb-none">
					<EmptyState title="No mission matches" />
					{filtered ? (
						<button
							className="rn-btn rn-btn--sm"
							onClick={() => {
								change({ live: false, mode: "all", side: "all", todo: false });
								onMap?.(null);
							}}
							type="button"
						>
							Show every mission
						</button>
					) : null}
				</div>
			) : grouped ? (
				<div className="jb-groups">
					{cadenceGroups(boardBands(shown)).map((group) => (
						<CadenceGroup
							group={group}
							key={group.cadence + group.label}
							now={now}
							picks={picks}
							signedIn={signedIn}
						>
							{group.bands.map((band) => (
								<Band
									band={band}
									chosenId={chosenId}
									key={band.playlist.id}
									now={now}
									onChoose={onChoose}
									picks={picks}
									signedIn={signedIn}
								/>
							))}
						</CadenceGroup>
					))}
				</div>
			) : (
				<ul className="jb-cards jb-cards--flat">
					{shown.map((row) => (
						<Card
							chosen={row.entry.id === chosenId}
							clock={active.sort === "ending"}
							flat
							key={row.entry.id}
							now={now}
							onChoose={onChoose}
							picks={picks}
							row={row}
						/>
					))}
				</ul>
			)}
		</section>
	);
}
