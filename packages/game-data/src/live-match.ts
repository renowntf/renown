// The match a signed-in player is in right now, as the home page shows it.
// The game server reports it; the API answers GET /api/renown/live with
// { match: LiveMatch | null }. Never cached: it holds one player's contracts.

import type { LiveRadar } from "./live-radar";
import type { PlaylistId } from "./playlist-ids";

export const TF_CLASS_IDS = [
	"scout",
	"soldier",
	"pyro",
	"demoman",
	"heavy",
	"engineer",
	"medic",
	"sniper",
	"spy",
] as const;

export type TfClassId = (typeof TF_CLASS_IDS)[number];

/** One merc on the server. The numbers are for this match only, as on the
 * in-game Mann vs. Machine scoreboard. */
export interface LiveMatchPlayer {
	alive: boolean;
	/** Steam avatar, when the server knows it. */
	avatarUrl: string | null;
	/** Null while the merc is still choosing a class. */
	classId: TfClassId | null;
	/** Credits this merc picked up. */
	credits: number;
	damage: number;
	displayName: string;
	healing: number;
	/** Stable for the match. Not the Steam id. */
	id: string;
	isYou: boolean;
	/** The merc's ping to the game server in milliseconds, as the in-game
	 * scoreboard shows it. Null or missing when the server did not say. */
	ping?: number | null;
	/** Null when the merc has no Renown record yet. */
	seasonLevel: number | null;
	support: number;
	tankDamage: number;
}

/** One of the signed-in player's contracts: where it stood when the match
 * started and where it stands now. */
export interface LiveMatchContract {
	id: string;
	progress: number;
	startProgress: number;
}

export type LiveMatchPhase = "setup" | "wave" | "won" | "lost";

/** The way out of an Expedition: a Teleporter that opens every few waves. */
export interface LiveMatchExtraction {
	/** When the open Teleporter closes. Null while it is closed. */
	closesAt: string | null;
	/** Cleared waves until the next Teleporter. 0 while one is open, and
	 * while one is called in and waits for the next wave to start. */
	inWaves: number;
	open: boolean;
}

export interface LiveMatch {
	connectAddress: string | null;
	contracts: readonly LiveMatchContract[];
	/** "normal", "intermediate", "advanced", "expert" or "nightmare". */
	difficulty: string | null;
	/** Ducks the run has earned so far. */
	ducksEarned: number;
	/** Null when the match has no extraction (every mode but Expeditions). */
	extraction: LiveMatchExtraction | null;
	/** Bonus XP the signed-in player carries and loses if they do not
	 * extract. */
	haul: number;
	/** The data centre the server runs in, an Alchemy location id such as
	 * "nbg1" or "sin". Null or missing when the API does not know it. */
	location?: string | null;
	mapId: string;
	maxPlayers: number;
	missionTitle: string;
	mode: "rift" | "expedition" | "aot";
	phase: LiveMatchPhase;
	/** An HTTPS URL on the game host that answers 204, for an exact ping.
	 * Null or missing: the site pings the location's metro instead. */
	pingUrl?: string | null;
	players: readonly LiveMatchPlayer[];
	playlistId: PlaylistId | null;
	/** Where the mercs stand (live-radar.ts): the last report, while it is
	 * current. Null or missing when the server sent none, as when nobody
	 * watched. */
	radar?: LiveRadar | null;
	/** Robots still to destroy in this wave; null when the server cannot tell. */
	robotsLeft: number | null;
	robotsTotal: number | null;
	serverId: string;
	serverLabel: string;
	startedAt: string;
	/** Expeditions: the server's threat, shown instead of the wave. */
	threat?: number | null;
	/** When the game server last reported. The page calls it lost after 30 s. */
	updatedAt: string;
	/** The wave being played, counted from 1. */
	wave: number;
	/** Stars for each wave already cleared, in order. */
	waveStars: readonly number[];
	/** Null for a run with no last wave. */
	waves: number | null;
	/** Renown XP the signed-in player has earned in this match. */
	xpEarned: number;
}
