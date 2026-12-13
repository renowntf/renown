"use client";

// The mission picker over the lobby (owner, 1 Dec 2026): the mission board
// in a dialog. The field map, the filters, the picks bar and every mission as
// a stamp, on the board's dark brown, scrolling inside the dialog. The order
// sheet is not repeated: the lobby already shows it beside the dialog.
// Choosing a stamp or a pin sets the lobby's mission and closes the dialog;
// ticking Queue or Suggest keeps it open. Modifiers opens the list of every
// modifier the board's playlists can roll (modifier-sheet.tsx) over it.

import type {
	ActivityServer,
	PlaylistEntry,
	PlaylistId,
	PlaylistState,
} from "@renown/game-data";
import { useState } from "react";

import { boardRows, playlistOfEntry } from "../board-view";
import type { PartyState } from "../use-party";
import { boardPicks, PickBar } from "./board-picks";
import { FieldMap } from "./field-map";
import { MissionBoard } from "./mission-board";
import { ModifierSheet } from "./modifier-sheet";
import { PartySheet, SheetHead } from "./party-parts";

import "../../styles/mission-picker.css";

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
	function choose(entryId: string) {
		const owner = playlistOfEntry(playlists, entryId);
		if (owner && owner !== selected.playlist.id) {
			onSelectPlaylist(owner);
		}
		onChooseEntry(entryId);
		onClose();
	}
	return (
		<PartySheet className="mpk" label="Pick missions" onClose={onClose}>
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
			<FieldMap
				activity={activity}
				chosen={chosen}
				cleared={cleared}
				onChoose={choose}
				playlists={playlists}
				selected={selected}
			/>
			<MissionBoard
				chosenId={chosen?.id ?? null}
				now={now}
				onChoose={choose}
				picks={picks}
				rows={boardRows(playlists, activity, cleared)}
				signedIn={authenticated}
			>
				{party && picks ? (
					<PickBar party={party} picks={picks} playlists={playlists} />
				) : null}
			</MissionBoard>
			{modifiersOpen ? (
				<ModifierSheet
					onClose={() => setModifiersOpen(false)}
					playlists={playlists}
				/>
			) : null}
		</PartySheet>
	);
}
