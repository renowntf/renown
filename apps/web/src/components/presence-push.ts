"use client";

// The merc's own comings and goings, pushed by the API (#1). A game server
// that reports them joined or gone sends PRESENCE_EVENT on their stream
// topic `queue:me` (game-data events.ts). The match bar, the server list,
// the queue and the party ask again at once instead of on their next poll,
// so joining a game shows on the site without a reload.
//
// `queue:me` needs a signed-in merc with Steam, or the whole stream is
// refused: it is followed only with the Steam ID of the party answer.
//
// The same topic says when the merc's party, invites or queue changed
// (QUEUE_EVENT): the party and the ticket ask again, nothing else does. And
// when a game server said their run ended (POST_MATCH_EVENT): the end
// screen and the post-match card ask again (use-post-match.ts).

import {
	POST_MATCH_EVENT,
	PRESENCE_EVENT,
	parsePresenceEvent,
	QUEUE_EVENT,
} from "@renown/game-data";
import { useEffect, useSyncExternalStore } from "react";

import { Store } from "@/lib/shared-store";

import { followStream } from "./chat/event-stream";
import {
	NO_PRESENCE,
	type PresenceState,
	presenceAfter,
	presenceBumped,
	presenceInGame,
} from "./presence-state";

const store = new Store<PresenceState>(NO_PRESENCE);
/** Counts the QUEUE_EVENTs, so each one is heard. */
const queueNews = new Store<number>(0);
/** Counts the POST_MATCH_EVENTs the same way. */
const postMatchNews = new Store<number>(0);

/** Follows the merc's own presence while `steamId` is set. */
export function usePresencePush(steamId: string | null): void {
	useEffect(() => {
		if (!steamId) {
			return;
		}
		const unfollow = followStream({
			onEvent(event) {
				if (event.type === QUEUE_EVENT) {
					queueNews.set(queueNews.get() + 1);
					return;
				}
				if (event.type === POST_MATCH_EVENT) {
					postMatchNews.set(postMatchNews.get() + 1);
					return;
				}
				const data =
					event.type === PRESENCE_EVENT ? parsePresenceEvent(event.data) : null;
				if (data) {
					store.set(presenceAfter(store.get(), data));
				}
			},
			// The stream could not resume: a push may be lost, ask again.
			onReset: () => store.set(presenceBumped(store.get())),
			topics: ["queue:me"],
		});
		return () => {
			unfollow();
			// Signed out or another account: what was pushed is not theirs.
			store.set({ ...store.get(), servers: [] });
		};
	}, [steamId]);
}

/** Calls `listener` on every push. Returns the function that stops it. */
export function onPresenceChange(listener: () => void): () => void {
	return store.subscribe(listener);
}

/** Calls `listener` when the merc's party, invites or queue changed. */
export function onQueueChange(listener: () => void): () => void {
	return queueNews.subscribe(listener);
}

/** Calls `listener` when a game server said the merc's run ended. */
export function onPostMatchChange(listener: () => void): () => void {
	return postMatchNews.subscribe(listener);
}

/** Whether the pushes say the merc is on a game server now. */
export function usePresenceInGame(): boolean {
	return useSyncExternalStore(
		store.subscribe,
		() => presenceInGame(store.get()),
		() => false
	);
}
