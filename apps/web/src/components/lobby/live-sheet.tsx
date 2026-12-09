"use client";

// The live board over the lobby: "You are deployed" on the Today list opens
// the match you are in (portal/live-board.tsx) in a dialog, the scoreboard
// the mission board used to show on top before Play became the lobby.

import type {
	LiveMatch,
	PlaylistState,
	PortalSnapshot,
} from "@renown/game-data";

import { LiveBoard } from "../portal/live-board";
import { PartySheet } from "../portal/party-parts";

export function LiveSheet({
	match,
	now,
	onClose,
	onOpenContracts,
	playlists,
	snapshot,
}: {
	match: LiveMatch;
	now: number;
	onClose: () => void;
	onOpenContracts: () => void;
	playlists: readonly PlaylistState[];
	snapshot: PortalSnapshot;
}) {
	return (
		<PartySheet className="lb-live-sheet" label="Your match" onClose={onClose}>
			<LiveBoard
				match={match}
				now={now}
				onOpenContracts={onOpenContracts}
				playlists={playlists}
				snapshot={snapshot}
			/>
		</PartySheet>
	);
}
