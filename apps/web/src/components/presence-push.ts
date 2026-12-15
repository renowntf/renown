"use client";

// The merc's own comings and goings, pushed by the API (#1). A game server
// that reports them joined or gone sends PRESENCE_EVENT on their stream
// topic `queue:me` (game-data events.ts). The match bar, the server list,
// the queue and the party ask again at once instead of on their next poll,
// so joining a game shows on the site without a reload.
//
// `queue:me` needs a signed-in merc with Steam, or the whole stream is
// refused: it is followed only with the Steam ID of the party answer.

import { PRESENCE_EVENT, parsePresenceEvent } from "@renown/game-data";
import { useEffect, useSyncExternalStore } from "react";

import { Store } from "@/lib/shared-store";

import { followStream } from "./chat/event-stream";

interface PresenceState {
	/** The last push said the merc is on a game server. */
	inGame: boolean;
	/** Bumped by every push, so listeners hear a repeat too. */
	serial: number;
}

const store = new Store<PresenceState>({ inGame: false, serial: 0 });

function note(inGame: boolean): void {
	store.set({ inGame, serial: store.get().serial + 1 });
}

/** Follows the merc's own presence while `steamId` is set. */
export function usePresencePush(steamId: string | null): void {
	useEffect(() => {
		if (!steamId) {
			return;
		}
		const unfollow = followStream({
			onEvent(event) {
				const data =
					event.type === PRESENCE_EVENT ? parsePresenceEvent(event.data) : null;
				if (data) {
					note(data.inGame);
				}
			},
			// The stream could not resume: a push may be lost, ask again.
			onReset: () => note(store.get().inGame),
			topics: ["queue:me"],
		});
		return () => {
			unfollow();
			store.set({ inGame: false, serial: store.get().serial + 1 });
		};
	}, [steamId]);
}

/** Calls `listener` on every push. Returns the function that stops it. */
export function onPresenceChange(listener: () => void): () => void {
	return store.subscribe(listener);
}

/** Whether the last push said the merc is on a game server. */
export function usePresenceInGame(): boolean {
	return useSyncExternalStore(
		store.subscribe,
		() => store.get().inGame,
		() => false
	);
}
