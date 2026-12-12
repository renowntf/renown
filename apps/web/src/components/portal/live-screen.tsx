"use client";

// The live match page (/live): the match you are in, as it happens, on a page
// of its own. The match bar on every screen (shell/queue-status-bar.tsx) leads
// here while a match is on. With no match it says so and leads back to Play.

import type {
	LiveMatch,
	PlaylistState,
	PortalSnapshot,
} from "@renown/game-data";

import { LiveBoard } from "./live-board";

export function LiveScreen({
	authenticated,
	match,
	now,
	onOpenContracts,
	onOpenPlay,
	playlists,
	snapshot,
}: {
	authenticated: boolean;
	match: LiveMatch | null;
	now: number;
	onOpenContracts: () => void;
	onOpenPlay: () => void;
	playlists: readonly PlaylistState[];
	snapshot: PortalSnapshot;
}) {
	if (match) {
		return (
			<LiveBoard
				match={match}
				now={now}
				onOpenContracts={onOpenContracts}
				playlists={playlists}
				snapshot={snapshot}
			/>
		);
	}
	return (
		<section className="rn-paper lv-none" data-testid="live-none">
			<h2>{authenticated ? "Not in a match" : "Sign in to follow"}</h2>
			<p>
				{authenticated
					? "Join a server and your match shows here, wave by wave."
					: "Sign in with Steam and your match shows here while you play."}
			</p>
			<button className="rn-btn rn-btn--go" onClick={onOpenPlay} type="button">
				Play
			</button>
		</section>
	);
}
