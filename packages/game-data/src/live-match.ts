// The match a signed-in player is in right now, as the home page shows it.
// The game server reports it; the API answers GET /api/renown/live with
// { match: LiveMatch | null }. Never cached: it holds one player's contracts.

import type { AotSide } from "./aot-routes";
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
	/** Kill assists in this run. Null or missing when the server did not
	 * say: a bot, a merc whose record has not loaded, an older plugin. */
	assists?: number | null;
	/** Steam avatar, when the server knows it. */
	avatarUrl: string | null;
	/** A bot that fills the team, not a merc. Missing means a merc. */
	bot?: boolean;
	/** Null while the merc is still choosing a class. */
	classId: TfClassId | null;
	/** Credits this merc picked up. */
	credits: number;
	damage: number;
	/** Deaths, as the game counts them. Null or missing from an older
	 * plugin. */
	deaths?: number | null;
	displayName: string;
	healing: number;
	/** Stable for the match. Not the Steam id. */
	id: string;
	isYou: boolean;
	/** Kills, as the game counts them. Null or missing from an older plugin. */
	kills?: number | null;
	/** The merc's ping to the game server in milliseconds, as the in-game
	 * scoreboard shows it. Null or missing when the server did not say. */
	ping?: number | null;
	/** Between waves: whether the merc has readied up for the next one. Null
	 * or missing while a wave runs, for a bot, and from an older plugin. */
	ready?: boolean | null;
	/** The Score column of the in-game scoreboard. Null or missing from an
	 * older plugin. */
	score?: number | null;
	/** Null when the merc has no Renown record yet. */
	seasonLevel: number | null;
	support: number;
	tankDamage: number;
	/** Where a merc is: on the team ("merc"), still on the team screen
	 * ("none") or in spectator. Missing means on the team (an older API). */
	team?: LiveMatchTeam;
}

/** The team a merc on the server is on, as the live report says it. Only
 * "merc" plays: the others are still joining and have no numbers. */
export type LiveMatchTeam = "merc" | "none" | "spectator";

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
	/** The side of the AOT mission as the game server reported it; null or
	 * missing on an MvM map or from an older server (aot-mission-side.ts). */
	aotSide?: AotSide | null;
	connectAddress: string | null;
	contracts: readonly LiveMatchContract[];
	/** "normal", "intermediate", "advanced", "expert" or "nightmare". */
	difficulty: string | null;
	/** Stars the run has earned so far (the field keeps its old name). */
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
	/** Seconds a wave was running at the last report: setup and the
	 * ready-up wait left out. Null or missing from an older server. */
	playedSeconds?: number | null;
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
	/** The API's clock when it answered (ISO). Missing from an older API. */
	serverTime?: string;
	/** The API's clock minus the device's when the page read the answer. Set
	 * by the page. Read it through liveMatchNow. */
	skewMs?: number;
	startedAt: string;
	/** When the game server last reported. The page calls it lost after 30 s. */
	updatedAt: string;
	/** False on a private server: the match has no public watch page. Missing
	 * from an older API. */
	watchable?: boolean;
	/** The wave being played, counted from 1. */
	wave: number;
	/** Between waves: when the countdown ends and the next wave starts. Null
	 * or missing while nothing counts down, and from an older plugin. */
	waveStartsAt?: string | null;
	/** Stars for each wave already cleared, in order. */
	waveStars: readonly number[];
	/** Null for a run with no last wave. */
	waves: number | null;
	/** Renown XP the signed-in player has earned in this match. */
	xpEarned: number;
}

/** Endless survival: the Expeditions playlist, or an Expedition on no
 * playlist. Raid, Escort and Gauntlet are Expeditions with waves to show.
 * It has none, only that it never ends. */
export const ENDLESS_SURVIVAL_LABEL = "Endless survival";

export function isEndlessSurvival(match: {
	mode: LiveMatch["mode"];
	playlistId?: PlaylistId | null;
}): boolean {
	return (
		match.mode === "expedition" &&
		(match.playlistId ?? "expeditions") === "expeditions"
	);
}

/** The API's time for a match, by the device's: a device clock can be minutes
 * off, and every time in a match is the server's. */
export function liveMatchNow(
	match: Pick<LiveMatch, "skewMs">,
	deviceNow: number
): number {
	return deviceNow + (match.skewMs ?? 0);
}

/** A report is counted on for this long while a wave runs; after that the
 * timer waits for the next one. A page that asks less often says so. */
const PLAY_CLOCK_REACH_MS = 30_000;

/** The match timer, in seconds: only the time a wave was running, not
 * setup or the ready-up wait. The server counts it at each report and the
 * page adds the time since while a wave runs. An older server sends no
 * count: then it is the time since the first merc arrived. */
export function liveMatchSeconds(
	match: {
		phase: LiveMatchPhase;
		playedSeconds?: number | null;
		startedAt: string;
		updatedAt?: string | null;
	},
	now: number,
	reachMs = PLAY_CLOCK_REACH_MS
): number {
	if (typeof match.playedSeconds !== "number") {
		return Math.max(0, Math.floor((now - Date.parse(match.startedAt)) / 1000));
	}
	const played = Math.max(0, Math.floor(match.playedSeconds));
	const reported = match.updatedAt ? Date.parse(match.updatedAt) : Number.NaN;
	if (match.phase !== "wave" || Number.isNaN(reported)) {
		return played;
	}
	const since = Math.min(reachMs, Math.max(0, now - reported));
	return played + Math.floor(since / 1000);
}
