"use client";

// The portal's one lobby queue (use-queue.ts), handed to the Play block on
// the home lobby and the mission board alike. It lives in the portal, not on
// a screen, so a player who opens Loadout or the Store while a server starts
// keeps their place.

import { createContext, useContext } from "react";

import type { QueueHandle } from "../use-queue";

export interface LobbyQueue {
	/** True with a real Steam session: only then can the player queue. */
	authenticated: boolean;
	now: number;
	queue: QueueHandle;
}

export const LobbyQueueContext = createContext<LobbyQueue | null>(null);

/** The lobby queue, or null outside the portal: Play then joins directly. */
export function useLobbyQueue(): LobbyQueue | null {
	return useContext(LobbyQueueContext);
}
