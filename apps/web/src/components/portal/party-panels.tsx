"use client";

// The sheet a party opens: the Steam friends list, to invite. Missions are
// picked on the mission board itself (board-picks.tsx). The party stands in
// the home lobby (lobby-squad.tsx), on its plates (party-room.ts).

import type { PartyState } from "../use-party";
import { PartyFriends } from "./party-friends";

import "../../styles/party.css";

/** The friends list, when it is open. */
export function PartyPanels({ party }: { party: PartyState }) {
	if (!(party.status && party.panel === "friends")) {
		return null;
	}
	return <PartyFriends party={party} status={party.status} />;
}
