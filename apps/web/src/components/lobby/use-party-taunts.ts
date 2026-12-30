"use client";

// Your party sees your taunts and you see theirs, in the lobby and on the end
// screen (game-data party-taunt.ts, POST /api/renown/party/taunt). A partner
// taunt a member starts can be joined for a few seconds: a note offers it,
// and joining starts it again on both mercs together.
//
// With reduced motion the stage shows a member's taunt as it shows yours: one
// still frame (squad/lineup-stage-taunts.ts).

import {
	PARTY_TAUNT_EVENT,
	PARTY_TAUNT_JOIN_MS,
	parsePartyTaunt,
} from "@renown/game-data";
import { useCallback, useEffect, useRef } from "react";
import { toast } from "sonner";

import { ask } from "../chat/chat-api";
import { followStream } from "../chat/event-stream";
import { usePartyId } from "../chat/use-party-chat";
import { heardTaunt } from "./party-taunt-plays";
import { playLobbyTaunt } from "./play-taunt";
import type { LobbyTaunt } from "./taunts";

const STEAM_ID = /^\d{17}$/;
const JOIN_NOTE = "party-taunt-join";
/** The note goes a little before the API stops taking a join. */
const JOIN_NOTE_MS = PARTY_TAUNT_JOIN_MS - 1500;

function tellParty(tauntId: string, partner?: string) {
	return ask(
		"/api/renown/party/taunt",
		{ body: { tauntId, with: partner }, method: "POST" },
		() => true,
		"Your party did not see your taunt"
	);
}

/**
 * Follows the party's taunts while a lineup is on screen, and answers with
 * how your own merc taunts: here at once, and for the party. `mercKey` is
 * your merc's key in the lineup, a Steam id in a party.
 */
export function usePartyTaunts({
	classId,
	mercKey,
}: {
	classId: string | null;
	mercKey: string;
}): (taunt: LobbyTaunt) => void {
	const partyId = usePartyId();
	const inParty = partyId !== null && STEAM_ID.test(mercKey);
	const classRef = useRef(classId);
	classRef.current = classId;

	useEffect(() => {
		if (!(partyId && inParty)) {
			return;
		}
		async function join(taunt: LobbyTaunt, starter: string) {
			const answer = await tellParty(taunt.id, starter);
			if (!answer.ok) {
				toast.error(answer.error);
				return;
			}
			playLobbyTaunt(starter, taunt);
			playLobbyTaunt(mercKey, taunt);
		}
		const unfollow = followStream({
			onEvent(event) {
				const taunted =
					event.type === PARTY_TAUNT_EVENT ? parsePartyTaunt(event.data) : null;
				const heard =
					taunted &&
					heardTaunt(taunted, { classId: classRef.current, steamId: mercKey });
				if (!heard) {
					return;
				}
				for (const merc of heard.mercs) {
					playLobbyTaunt(merc, heard.taunt);
				}
				if (heard.joinable) {
					const starter = taunted.steamId;
					toast(`${heard.taunt.name}: a partner is wanted`, {
						action: {
							label: "Join",
							onClick: () => void join(heard.taunt, starter),
						},
						duration: JOIN_NOTE_MS,
						id: JOIN_NOTE,
					});
				}
			},
			topics: [`party:${partyId}`],
		});
		return () => {
			unfollow();
			toast.dismiss(JOIN_NOTE);
		};
	}, [partyId, inParty, mercKey]);

	return useCallback(
		(taunt: LobbyTaunt) => {
			playLobbyTaunt(mercKey, taunt);
			if (inParty) {
				void tellParty(taunt.id);
			}
		},
		[inParty, mercKey]
	);
}
