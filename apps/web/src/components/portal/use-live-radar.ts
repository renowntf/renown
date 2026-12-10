"use client";

// The radar of the match on the live board (game-data live-radar.ts). It
// starts from the last report the board's match answer carried, then follows
// the match's topic `live:<serverId>` of the event stream. Following it is
// what asks for positions: the game server sends them only while somebody
// follows, and only when a merc moved, turned, died, came back or changed
// class. Nothing here asks on a timer.

import {
	LIVE_RADAR_EVENT,
	type LiveRadar,
	liveRadarTopic,
	newerRadar,
	parseLiveRadar,
} from "@renown/game-data";
import { useEffect, useState } from "react";

import { followStream } from "../chat/event-stream";

/** The newest radar of the server's match, or null before the first one. */
export function useLiveRadar(
	serverId: string,
	answered: LiveRadar | null | undefined
): LiveRadar | null {
	const [pushed, setPushed] = useState<{
		radar: LiveRadar;
		serverId: string;
	} | null>(null);
	useEffect(() => {
		if (!serverId) {
			return;
		}
		return followStream({
			onEvent(event) {
				const next =
					event.type === LIVE_RADAR_EVENT ? parseLiveRadar(event.data) : null;
				if (next) {
					setPushed((shown) => ({
						radar:
							shown?.serverId === serverId
								? (newerRadar(shown.radar, next) ?? next)
								: next,
						serverId,
					}));
				}
			},
			topics: [liveRadarTopic(serverId)],
		});
	}, [serverId]);
	// A report pushed for another server (the player moved on) is not shown.
	const own = pushed?.serverId === serverId ? pushed.radar : null;
	return newerRadar(own, answered ?? null);
}
