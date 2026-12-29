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
