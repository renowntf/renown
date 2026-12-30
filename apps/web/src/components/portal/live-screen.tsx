"use client";

// The live page. /live: your own match on top while you are in one (the
// match bar on every screen, shell/queue-status-bar.tsx, leads here), then
// every running public match (live-watch-list.tsx). /live/<serverId>: one
// match. Yours shows your board; anybody else's shows the same board in its
// public mode, with real-time radar and nothing that is one player's
// own. A match that ended or is not public sends you to the list.

import type {
	LiveMatch,
	PlaylistState,
	PortalSnapshot,
} from "@renown/game-data";
import { usePathname } from "next/navigation";

import { useWatchMatch } from "../use-watch";
import { LiveBoard } from "./live-board";
import { WatchList } from "./live-watch-list";

import "../../styles/live.css";

/** The server of a watch page address (/live/<serverId>), or null. */
export function watchedServerId(pathname: string | null): string | null {
	const found = (pathname ?? "").match(/^\/live\/([A-Za-z0-9_-]{1,64})\/?$/);
	return found?.[1] ?? null;
}

type BoardProps = {
	now: number;
	onOpenContracts: () => void;
	playlists: readonly PlaylistState[];
	snapshot: PortalSnapshot;
};

function WatchOne({
	onOpenPlay,
	serverId,
	...board
}: BoardProps & { onOpenPlay: () => void; serverId: string }) {
	const watched = useWatchMatch(serverId);
	if (watched.state === "live") {
		return <LiveBoard match={watched.match} watching {...board} />;
	}
	if (watched.state === "loading" || watched.state === "failed") {
		return (
			<p className="lv-watch__notice" role="status">
				{watched.state === "loading"
					? "Finding the match"
					: "The match did not load. Trying again."}
			</p>
		);
	}
	return (
		<WatchList
			inMatch={false}
			notice="That match has ended, or its server is private."
			now={board.now}
			onOpenPlay={onOpenPlay}
		/>
	);
}

export function LiveScreen({
	match,
	onOpenPlay,
	...props
}: BoardProps & {
	match: LiveMatch | null;
	onOpenPlay: () => void;
}) {
	const serverId = watchedServerId(usePathname());
	if (serverId && match?.serverId !== serverId) {
		return <WatchOne onOpenPlay={onOpenPlay} serverId={serverId} {...props} />;
	}
	return (
		<div className="lv-page">
			{match ? <LiveBoard match={match} {...props} /> : null}
			{serverId ? null : (
				<WatchList
					exclude={match?.serverId}
					inMatch={match !== null}
					now={props.now}
					onOpenPlay={onOpenPlay}
				/>
			)}
		</div>
	);
}
