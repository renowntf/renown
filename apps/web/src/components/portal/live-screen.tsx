"use client";

// The live page. /live: your own match on top while you are in one (the
// match bar on every screen, shell/queue-status-bar.tsx, leads here), then
// every running public match (live-watch-list.tsx). /live/<serverId>: one
// match. Yours shows your board; anybody else's shows the same board in its
// public mode, with real-time radar and nothing that is one player's
// own. A match that ended or is not public sends you to the list.
//
// The board is a chunk of its own: with no match to draw, the page is the
// list, and does not wait for the board's code.

import type {
	LiveMatch,
	PlaylistState,
	PortalSnapshot,
} from "@renown/game-data";
import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import { useDeferredValue, useEffect } from "react";

import { warmLater } from "../shell/warm-later";
import { useWatchMatch } from "../use-watch";
import { WatchList } from "./live-watch-list";

import "../../styles/live.css";

const loadBoard = () => import("./live-board");
const LiveBoard = dynamic(() =>
	import("./live-board").then((module) => module.LiveBoard)
);
warmLater(loadBoard);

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
	// The notice stands until the board's code is there too.
	const boardReady = useDeferredValue(watched.state === "live");
	useEffect(() => {
		// Asked for beside the match, not after it. One that did not come is
		// asked for again when the board is drawn.
		loadBoard().catch(() => undefined);
	}, []);
	if (watched.state === "live" && boardReady) {
		return <LiveBoard match={watched.match} watching {...board} />;
	}
	if (watched.state !== "gone") {
		return (
			<p className="lv-watch__notice" role="status">
				{watched.state === "failed"
					? "The match did not load. Trying again."
					: "Finding the match"}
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
	// Your match joins the page once the board's code is there: the list moves
	// down once, for the whole board.
	const boardReady = useDeferredValue(match !== null);
	if (serverId && match?.serverId !== serverId) {
		return <WatchOne onOpenPlay={onOpenPlay} serverId={serverId} {...props} />;
	}
	return (
		<div className="lv-page">
			{match && boardReady ? <LiveBoard match={match} {...props} /> : null}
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
