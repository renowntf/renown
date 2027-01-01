"use client";

// The mission picker over the lobby (owner, 1 Dec 2026): the mission board
// in a dialog. On a wide screen the whole field map stands beside the mission
// list: the map sets how tall the dialog is and the list scrolls at that
// height (#324). On a tablet or a phone the list comes first and the Map
// button opens the map over it (#319). The list has the filters, the picks bar
// and every mission as a stamp, on the board's dark brown. The order sheet is
// not repeated: the lobby already shows it beside the dialog.
// Choosing a stamp sets the lobby's mission and closes the dialog; ticking
// Queue or Suggest keeps it open. A site on the field map filters the stamps
// by its map and picks nothing; the filter stays for this tab, through Back
// and Forward, until it is taken off. Modifiers opens the list of every
// modifier the board's playlists can roll (modifier-sheet.tsx) over it.

import type {
	ActivityServer,
	PlaylistEntry,
	PlaylistId,
	PlaylistState,
} from "@renown/game-data";
import { useId, useState } from "react";

import {
	BOARD_MAP_KEY,
	boardMap,
	boardRows,
	playlistOfEntry,
} from "../board-view";
import type { PartyState } from "../use-party";
import { boardPicks, PickBar } from "./board-picks";
import { FieldMap } from "./field-map";
import { MissionBoard } from "./mission-board";
import { ModifierSheet } from "./modifier-sheet";
import { PartySheet, SheetHead } from "./party-parts";

import "../../styles/mission-picker.css";
import "../../styles/mission-picker-phone.css";

function readMap(): string | null {
	try {
		return window.sessionStorage.getItem(BOARD_MAP_KEY);
	} catch {
		return null;
	}
}

function saveMap(mapId: string | null) {
	try {
		if (mapId) {
			window.sessionStorage.setItem(BOARD_MAP_KEY, mapId);
		} else {
			window.sessionStorage.removeItem(BOARD_MAP_KEY);
		}
	} catch {
		// A private window may refuse to save; the filter still works.
	}
}

export function MissionPicker({
	activity,
	authenticated,
	chosen,
	cleared,
	now,
	onChooseEntry,
	onClose,
	onSelectPlaylist,
	party,
	playlists,
	queueOpen,
	selected,
}: {
	activity: readonly ActivityServer[];
	authenticated: boolean;
	chosen: PlaylistEntry | null;
	cleared: ReadonlySet<string>;
	now: number;
	onChooseEntry: (entryId: string) => void;
	onClose: () => void;
	onSelectPlaylist: (id: PlaylistId) => void;
	/** The party, when the queue is open: then the stamps take ticks. */
	party: PartyState | null;
	playlists: readonly PlaylistState[];
	/** True when the party queue runs (play is open and the API has it). */
	queueOpen: boolean;
	selected: PlaylistState;
}) {
	const picks = party && queueOpen ? boardPicks(party, playlists) : null;
	const [modifiersOpen, setModifiersOpen] = useState(false);
	const [mapOpen, setMapOpen] = useState(false);
	const mapPanel = useId();
	const rows = boardRows(playlists, activity, cleared);
	const [savedMap, setSavedMap] = useState<string | null>(readMap);
	// A map with no mission on now any more filters nothing.
	const map = boardMap(rows, savedMap);
	function filterMap(mapId: string | null) {
		setSavedMap(mapId);
		saveMap(mapId);
	}
	function choose(entryId: string) {
		const owner = playlistOfEntry(playlists, entryId);
		if (owner && owner !== selected.playlist.id) {
			onSelectPlaylist(owner);
		}
		onChooseEntry(entryId);
		onClose();
	}
	return (
		<PartySheet className="mpick" label="Pick missions" onClose={onClose}>
			<SheetHead
				actions={
					<button
						aria-haspopup="dialog"
						className="rn-btn rn-btn--sm"
						onClick={() => setModifiersOpen(true)}
						type="button"
					>
						Modifiers
					</button>
				}
				label="Find a game"
				onClose={onClose}
			>
				Missions
			</SheetHead>
			<div className="mpick__split">
				<div className="mpick__side">
					<button
						aria-controls={mapPanel}
						aria-expanded={mapOpen}
						className="rn-btn rn-btn--sm mpick__map-toggle"
						onClick={() => setMapOpen(!mapOpen)}
						type="button"
					>
						{mapOpen ? "Hide the map" : "Map"}
					</button>
					<div
						className={`mpick__map ${mapOpen ? "is-open" : ""}`}
						id={mapPanel}
					>
						<FieldMap
							activity={activity}
							cleared={cleared}
							map={map}
							onMap={(mapId) => filterMap(mapId === map ? null : mapId)}
							playlists={playlists}
							selected={selected}
						/>
					</div>
				</div>
				<div className="mpick__list">
					<MissionBoard
						chosenId={chosen?.id ?? null}
						map={map}
						now={now}
						onChoose={choose}
						onMap={filterMap}
						picks={picks}
						rows={rows}
						signedIn={authenticated}
					>
						{party && picks ? (
							<PickBar party={party} picks={picks} playlists={playlists} />
						) : null}
					</MissionBoard>
				</div>
			</div>
			{modifiersOpen ? (
				<ModifierSheet
					onClose={() => setModifiersOpen(false)}
					playlists={playlists}
				/>
			) : null}
		</PartySheet>
	);
}
