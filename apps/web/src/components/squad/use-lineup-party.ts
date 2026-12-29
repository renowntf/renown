"use client";

// The party that sees where your merc looks (use-lineup-looks.ts). On the
// home lobby the chat dock follows the party already. The end screen
// (app/match/page.tsx) has no chat dock, so its lineup asks by itself: when
// it comes into view, and again when the API says the party changed, never
// on a timer. It reads the party chat and not the party desk, as asking the
// desk counts as the merc being here.

import { useEffect, useState } from "react";

import { readPartyChat } from "../chat/chat-api";
import { usePartyId } from "../chat/use-party-chat";
import {
	onPresenceChange,
	onQueueChange,
	usePresencePush,
} from "../presence-push";
import { partyAfter } from "./lineup-look";

export function useLineupParty({
	asks,
	docked,
	steamId,
}: {
	/** The lineup is in view and someone in it could be watching. */
	asks: boolean;
	/** The page has the chat dock, which knows the party. */
	docked: boolean;
	/** Your own Steam ID, or null for a guest. */
	steamId: string | null;
}): string | null {
	const dockParty = usePartyId();
	const [asked, setAsked] = useState<string | null | undefined>();
	const asking = asks && !docked && steamId !== null;

	useEffect(() => {
		if (!asking) {
			return;
		}
		let controller = new AbortController();
		const read = async () => {
			controller.abort();
			controller = new AbortController();
			const { signal } = controller;
			const answer = await readPartyChat(null, signal);
			if (!signal.aborted) {
				setAsked((known) => partyAfter(known, answer));
			}
		};
		void read();
		const stopQueue = onQueueChange(() => void read());
		const stopPresence = onPresenceChange(() => void read());
		return () => {
			controller.abort();
			stopQueue();
			stopPresence();
		};
	}, [asking]);

	// The chat answers a merc with Steam only, so once it did the merc's own
	// topic may be followed (presence-push.ts).
	usePresencePush(asking && asked !== undefined ? steamId : null);

	return docked ? dockParty : (asked ?? null);
}
