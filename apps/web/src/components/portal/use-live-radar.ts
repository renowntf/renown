"use client";

// The radar of the match on the live board (game-data live-radar.ts). It
// starts from the last report the board's match answer carried, then follows
// the match's topic of the event stream: `live:<serverId>` for a merc in the
// match (real time, theirs only), `watch:<serverId>` for anybody else (the
// public page, WATCH_DELAY_MS behind the game). Following it is what asks
// for positions: the game server sends them only while somebody follows,
// and only when something moved, turned, died, came back or changed class.
// Nothing here asks on a timer.

import {
	LIVE_RADAR_EVENT,
	type LiveRadar,
	liveRadarTopic,
	newerRadar,
	parseLiveRadar,
	watchRadarTopic,
} from "@renown/game-data";
import { useEffect, useState } from "react";

import { followStream } from "../chat/event-stream";

/** The newest radar of the server's match, or null before the first one. */
export function useLiveRadar(
	serverId: string,
	answered: LiveRadar | null | undefined,
	watching = false
): LiveRadar | null {
	const [pushed, setPushed] = useState<{
		radar: LiveRadar;
		topic: string;
	} | null>(null);
	const topic = serverId
		? watching
			? watchRadarTopic(serverId)
			: liveRadarTopic(serverId)
		: "";
	useEffect(() => {
		if (!topic) {
			return;
		}
		return followStream({
			onEvent(event) {
				const next =
					event.type === LIVE_RADAR_EVENT && event.topic === topic
						? parseLiveRadar(event.data)
						: null;
				if (next) {
					setPushed((shown) => ({
						radar:
							shown?.topic === topic
								? (newerRadar(shown.radar, next) ?? next)
								: next,
						topic,
					}));
				}
			},
			topics: [topic],
		});
	}, [topic]);
	// A report pushed for another server (the player moved on) is not shown.
	const own = pushed?.topic === topic ? pushed.radar : null;
	return newerRadar(own, answered ?? null);
}
