// What the lobby needs to know before it draws: whether play is open, whether
// the party queue stands in for the direct Play, the mission on the order
// sheet and what the player cleared.

import type {
	PartyQueue,
	PlaylistEntry,
	PlaylistState,
	PortalSnapshot,
} from "@renown/game-data";

import type { EnlistmentState, PlayGate } from "../enlistment";
import {
	clearedEntryIds,
	type MissionClears,
	missionClears,
} from "../mission-progress";
import { type ActivityStatus, mapHeroImage } from "../playlist-data";
import type { PartyState } from "../use-party";

export interface PlayState {
	/** True before the servers open: enlisting stands in for Play. Without a
	 * network there is no answer, and Play says "offline" instead. */
	closed: boolean;
	/** True once the API has the party of a merc signed in with Steam. */
	partyOn: boolean;
	/** The party's queue while it is in one, else null. */
	queue: PartyQueue | null;
	/** True when "Find a game" stands in for the direct Play. */
	queueOpen: boolean;
}

export function playState(
	gate: EnlistmentState,
	activityStatus: ActivityStatus,
	party: PartyState | undefined
): PlayState {
	const partyOn = party?.availability === "ready" && party.status !== null;
	return {
		closed: !gate.open && activityStatus !== "offline",
		partyOn,
		queue: partyOn ? (party?.status?.queue ?? null) : null,
		queueOpen: partyOn && party?.status?.open === true,
	};
}

/** True while the button on the order sheet may still change. The play gate,
 * the servers and the party each answer on their own, and what stands there
 * at the end is taller than the Play that waits for them. With play closed
 * the enlisting waits for the gate alone. */
export function actionPending(
	activityStatus: ActivityStatus,
	servers: number,
	party: PartyState | undefined,
	gate: PlayGate
): boolean {
	if (activityStatus === "offline") {
		return false;
	}
	if (gate.status === "loading") {
		return true;
	}
	if (!gate.open) {
		return false;
	}
	return (
		(activityStatus === "loading" && servers === 0) ||
		party?.availability === "loading"
	);
}

/** The mission on the order sheet: the one picked, or once it has left the
 * rotation, the first of the playlist. */
export function chosenEntry(
	selected: PlaylistState,
	entryChoice: string | null
): PlaylistEntry | null {
	return (
		selected.current.entries.find(
			(candidate) => candidate.id === entryChoice
		) ??
		selected.current.entries[0] ??
		null
	);
}

/**
 * The mission the party's queue is about, which the lobby shows over the one
 * picked on the order sheet, so the sheet, the background and "Your match is
 * ready" never name two maps (#86). Once a server holds the slots, the
 * match's; while the queue searches, the sheet's own mission when the queue
 * takes it, else the first it waits for. Null with no queue, a queue for any
 * mission, or a mission that has left the rotation.
 */
export function queuedEntry(
	playlists: readonly PlaylistState[],
	queue: PartyQueue | null,
	entryChoice: string | null
): { entry: PlaylistEntry; state: PlaylistState } | null {
	if (!queue) {
		return null;
	}
	let wanted: readonly string[] = queue.entryIds;
	if (queue.match?.entryId) {
		wanted = [queue.match.entryId];
	} else if (entryChoice && queue.entryIds.includes(entryChoice)) {
		wanted = [entryChoice];
	}
	for (const id of wanted) {
		for (const state of playlists) {
			const entry = state.current.entries.find(
				(candidate) => candidate.id === id
			);
			if (entry) {
				return { entry, state };
			}
		}
	}
	return null;
}

/** The photograph of the mission on the order sheet, as the lobby shows it
 * and the Loadout stands the merc in front of: the queue's mission while
 * there is one. */
export function chosenMissionPhoto(
	playlists: readonly PlaylistState[],
	selectedId: string,
	entryChoice: string | null,
	queue: PartyQueue | null = null
): string {
	const selected =
		playlists.find((state) => state.playlist.id === selectedId) ?? playlists[0];
	const entry =
		queuedEntry(playlists, queue, entryChoice)?.entry ??
		(selected ? chosenEntry(selected, entryChoice) : null);
	return mapHeroImage(entry?.mapId);
}

/**
 * What the signed-in player has cleared, by rotation round. The party API
 * knows the rounds: `me.cleared` is this round, `me.clearedBefore` earlier
 * ones. Their contracts only know that a mission was ever cleared, so a clear
 * read from them alone counts as an earlier round: the mission shows open
 * again with its mark, never wrongly as done. A guest sees no marks.
 */
export function clearedMissions(
	authenticated: boolean,
	playlists: readonly PlaylistState[],
	selected: PlaylistState,
	snapshot: PortalSnapshot,
	party: PartyState | undefined
): MissionClears {
	if (!authenticated) {
		return missionClears([]);
	}
	const me = party?.status?.me;
	const entries = [
		...playlists.flatMap((state) => state.current.entries),
		...selected.next.entries,
	];
	// An Expedition and the timed objectives have nothing to clear on the board:
	// the party API counts them for the queue only (mission-progress.ts).
	const endless = new Set(
		entries.filter((entry) => entry.mode === "expedition").map(({ id }) => id)
	);
	const thisRound = (me?.cleared ?? []).filter((id) => !endless.has(id));
	const ever = clearedEntryIds(entries, snapshot, [
		...thisRound,
		...(me?.clearedBefore ?? []),
	]);
	return missionClears(thisRound, ever);
}
