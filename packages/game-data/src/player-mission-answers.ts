// What the API answers about the missions of the Mission workshop
// (player-mission.ts): the maker's own list and drafts, and a shared page.

import type { PlayerMission } from "./player-mission";

/** One of the maker's own missions, as the editor opens it. */
export interface OwnPlayerMission {
	id: string;
	mission: PlayerMission;
	/** Goes up with every save; a save names the one it changes. */
	revision: number;
	/** `current` is false while the page shows an older save. */
	shared: { at: string; current: boolean } | null;
	/** Staff took the page down: why, and it cannot be shared again. */
	takenDown: { at: string; reason: string } | null;
	updatedAt: string;
}

export interface OwnPlayerMissionsAnswer {
	missions: OwnPlayerMission[];
}

/** A shared mission, as everyone sees it. */
export interface SharedPlayerMission {
	id: string;
	/** The maker's name, and their Steam ID for their profile. */
	maker: { name: string; steamId: string | null };
	mission: PlayerMission;
	sharedAt: string;
}

/** A shared mission on a Renown server, as its party's mercs see it
 * (renowntf/renown#360). */
export interface PlayerMissionRun {
	/** Whether this merc may stop it: they lead its party. */
	canStop: boolean;
	/** Where to join, once the server plays the mission. */
	connectAddress: string | null;
	/** Why it is over, in words for the page. Null while it runs. */
	ended: string | null;
	missionId: string;
	/** The server's name. */
	server: string;
	startedAt: string;
	state: "ended" | "ready" | "starting";
}

/** The start button on a shared mission's page. */
export interface PlayerMissionPlayAnswer {
	/** Why this merc cannot start it now, other than a missing server. */
	blocked: string | null;
	/** Whether a Renown server could take the mission now. */
	free: boolean;
	/** Mercs in the party, this one too. */
	party: number;
	/** The run this merc's party has, of any mission, or its last one of this
	 * mission for some minutes. */
	run: PlayerMissionRun | null;
}
