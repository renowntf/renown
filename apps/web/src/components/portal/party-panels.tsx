"use client";

// The sheet a party opens: your party code, the box to join with a code,
// and the Steam friends list, to invite. Missions are
// picked on the mission board itself (board-picks.tsx). The party stands in
// the home lobby (lobby-squad.tsx), on its plates (party-room.ts).

import type { PartyState } from "../use-party";
import { PartyFriends } from "./party-friends";

import "../../styles/party.css";

/** The party sheet, when it is open (to invite, or to join with a code). */
export function PartyPanels({ party }: { party: PartyState }) {
	if (!(party.status && party.panel)) {
		return null;
	}
	return <PartyFriends party={party} status={party.status} />;
}
