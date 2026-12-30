"use client";

// Join now on the Expeditions card says that TF2 opens once a server is up
// (expedition-servers.tsx). The card leaves the page as soon as the queue holds
// slots, before the server has loaded, so the promise is kept here and the
// portal's frame (renown-portal.tsx) keeps it on every screen.

import type { PartyQueue } from "@renown/game-data";
import { useEffect } from "react";

import { launchGame } from "../launch";
import { openedBefore } from "./queue-opened";

/** True from the press of Join now until TF2 opened or the queue ended. */
let promised = false;
/** Whether the queue was seen since: gone after that, it ended. */
let queued = false;

/** Join now was pressed, or with false the queue refused it. */
export function promiseLaunch(on: boolean): void {
	promised = on;
	queued = false;
}

/**
 * The address to open TF2 on, once: when a promised slot is ready. A queue
 * that ended first takes the promise with it.
 */
export function promisedAddress(queue: PartyQueue | null): string | null {
	if (!promised) {
		return null;
	}
	if (!queue) {
		promised = !queued;
		return null;
	}
	queued = true;
	const address = queue.stage === "ready" ? queue.match?.connectAddress : null;
	if (!address) {
		return null;
	}
	promised = false;
	return address;
}

/** Opens TF2 when the slot a Join now asked for is ready. */
export function useExpeditionLaunch(queue: PartyQueue | null): void {
	useEffect(() => {
		const connectAddress = promisedAddress(queue);
		if (!(queue && connectAddress)) {
			return;
		}
		// The same name for a slot as useAutoConnect's (ticket-action.tsx).
		if (!openedBefore(`${queue.match?.serverId}:${queue.joinedAt}`)) {
			launchGame({ connectAddress });
		}
	}, [queue]);
}
