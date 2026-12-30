"use client";

// The match the signed-in player is in right now. Asked for only while some
// server has mercs on it (nobody can be in a match on an empty network), in
// the minutes after the player opened TF2 from the site, and while the last
// answer had a match.

import { env } from "@renown/env/web";
import type {
	LiveMatch,
	LiveMatchContract,
	LiveMatchExtraction,
	LiveMatchPhase,
	LiveMatchPlayer,
	TfClassId,
} from "@renown/game-data";
import {
	isAotSide,
	isPlaylistId,
	isServerLocationId,
	liveMatchSeconds,
	parseLiveRadar,
	TF_CLASS_IDS,
} from "@renown/game-data";
import { useEffect, useState } from "react";

import { filledText, isRecord } from "@/lib/api-read";
import { limited } from "@/lib/request-limit";

import { onPresenceChange, usePresenceInGame } from "./presence-push";

/** How often to ask while a match is on, and while waiting for one to start. */
export const LIVE_POLL_MS = 5000;
/** Between waves: who is ready and the countdown move faster than a wave. */
export const SETUP_POLL_MS = 2500;
export const IDLE_POLL_MS = 20_000;
/** Right after a launch: often, for a few minutes (launch-watch.ts). */
export const LAUNCH_POLL_MS = 3000;
export const LAUNCH_WATCH_MS = 180_000;

/** After this long without a report the board says the signal is lost. */
export const LIVE_LOST_AFTER_MS = 30_000;

/** The board's clock. Once the signal is lost it stops where it got to. */
export function boardSeconds(
	match: Pick<LiveMatch, "phase" | "playedSeconds" | "startedAt" | "updatedAt">,
	now: number
): number {
	return liveMatchSeconds(
		match,
		Math.min(now, Date.parse(match.updatedAt) + LIVE_LOST_AFTER_MS)
	);
}

const PHASES: readonly LiveMatchPhase[] = ["setup", "wave", "won", "lost"];

function count(value: unknown): number {
	return typeof value === "number" && Number.isFinite(value)
		? Math.max(0, Math.trunc(value))
		: 0;
}

/** A number the server may leave out (an older plugin): null then. */
function maybeCount(value: unknown): number | null {
	return typeof value === "number" && Number.isFinite(value)
		? Math.max(0, Math.trunc(value))
		: null;
}

function parsePlayer(value: unknown, index: number): LiveMatchPlayer | null {
	if (!isRecord(value)) {
		return null;
	}
	const displayName = filledText(value.displayName);
	if (!displayName) {
		return null;
	}
	return {
		alive: value.alive !== false,
		assists: maybeCount(value.assists),
		avatarUrl: filledText(value.avatarUrl),
		bot: value.bot === true,
		classId: TF_CLASS_IDS.includes(value.classId as TfClassId)
			? (value.classId as TfClassId)
			: null,
		credits: count(value.credits),
		damage: count(value.damage),
		deaths: maybeCount(value.deaths),
		displayName,
		healing: count(value.healing),
		id: filledText(value.id) ?? `${index}:${displayName}`,
		isYou: value.isYou === true,
		kills: maybeCount(value.kills),
		// TF2 shows ping up to 999; anything past that is a broken report.
		ping:
			typeof value.ping === "number" &&
			Number.isFinite(value.ping) &&
			value.ping >= 0 &&
			value.ping < 1000
				? Math.round(value.ping)
				: null,
		ready: typeof value.ready === "boolean" ? value.ready : null,
		score: maybeCount(value.score),
		seasonLevel:
			typeof value.seasonLevel === "number" ? count(value.seasonLevel) : null,
		support: count(value.support),
		tankDamage: count(value.tankDamage),
		// Still on the team screen or in spectator. An older API says
		// nothing: on the team.
		team:
			value.team === "none" || value.team === "spectator" ? value.team : "merc",
	};
}

function parseContract(value: unknown): LiveMatchContract | null {
	if (!isRecord(value)) {
		return null;
	}
	const id = filledText(value.id);
	if (!id) {
		return null;
	}
	const progress = count(value.progress);
	return {
		id,
		progress,
		startProgress: Math.min(progress, count(value.startProgress)),
	};
}

/** The Expedition's way out. An API from before extraction sends none. */
function parseExtraction(value: unknown): LiveMatchExtraction | null {
	if (!isRecord(value)) {
		return null;
	}
	const closesAt = filledText(value.closesAt);
	const open =
		value.open === true &&
		closesAt !== null &&
		!Number.isNaN(Date.parse(closesAt));
	return {
		closesAt: open ? closesAt : null,
		inWaves: open ? 0 : count(value.inWaves),
		open,
	};
}

/** Reads the API answer. Anything that is not a whole match counts as none.
 * `deviceNow` is the device's clock when the answer came. */
export function parseLiveMatch(
	value: unknown,
	deviceNow = Date.now()
): LiveMatch | null {
	const match = isRecord(value) ? value.match : null;
	if (!isRecord(match)) {
		return null;
	}
	const mapId = filledText(match.mapId);
	const startedAt = filledText(match.startedAt);
	const updatedAt = filledText(match.updatedAt);
	const waveStartsAt = filledText(match.waveStartsAt);
	const serverNow = Date.parse(filledText(match.serverTime) ?? "");
	if (
		!(mapId && startedAt && updatedAt && Array.isArray(match.players)) ||
		Number.isNaN(Date.parse(startedAt)) ||
		Number.isNaN(Date.parse(updatedAt))
	) {
		return null;
	}
	const players = match.players.flatMap((player, index) => {
		const parsed = parsePlayer(player, index);
		return parsed ? [parsed] : [];
	});
	const mode =
		match.mode === "expedition" || match.mode === "aot" ? match.mode : "rift";
	return {
		...(isAotSide(match.aotSide) ? { aotSide: match.aotSide } : {}),
		connectAddress: filledText(match.connectAddress),
		contracts: Array.isArray(match.contracts)
			? match.contracts.flatMap((contract) => {
					const parsed = parseContract(contract);
					return parsed ? [parsed] : [];
				})
			: [],
		difficulty: filledText(match.difficulty),
		ducksEarned: count(match.ducksEarned),
		extraction: parseExtraction(match.extraction),
		haul: count(match.haul),
		location: isServerLocationId(match.location) ? match.location : null,
		mapId,
		maxPlayers: Math.max(
			players.filter((player) => !player.bot).length,
			count(match.maxPlayers)
		),
		missionTitle: filledText(match.missionTitle) ?? "",
		mode,
		phase: PHASES.includes(match.phase as LiveMatchPhase)
			? (match.phase as LiveMatchPhase)
			: "wave",
		pingUrl: filledText(match.pingUrl),
		playedSeconds:
			typeof match.playedSeconds === "number"
				? count(match.playedSeconds)
				: null,
		players,
		playlistId: isPlaylistId(match.playlistId) ? match.playlistId : null,
		// Where the mercs stand; live-radar.ts keeps it current by push.
		radar: parseLiveRadar(match.radar),
		robotsLeft:
			typeof match.robotsLeft === "number" ? count(match.robotsLeft) : null,
		robotsTotal:
			typeof match.robotsTotal === "number" ? count(match.robotsTotal) : null,
		serverId: filledText(match.serverId) ?? "",
		serverLabel: filledText(match.serverLabel) ?? "",
		...(Number.isNaN(serverNow) ? {} : { skewMs: serverNow - deviceNow }),
		startedAt,
		updatedAt,
		...(match.watchable === false ? { watchable: false } : {}),
		wave: Math.max(1, count(match.wave)),
		waveStartsAt:
			waveStartsAt && !Number.isNaN(Date.parse(waveStartsAt))
				? waveStartsAt
				: null,
		waveStars: Array.isArray(match.waveStars)
			? match.waveStars.map((stars) => Math.min(5, count(stars)))
			: [],
		waves: typeof match.waves === "number" ? count(match.waves) || null : null,
		xpEarned: count(match.xpEarned),
	};
}

export interface LiveAskState {
	/** Some server has mercs on it (the server list's player counts). */
	busy: boolean;
	/** The last answer had a match. */
	inMatch: boolean;
	signedIn: boolean;
	/** TF2 was opened from the site a moment ago (launch-watch.ts). */
	watching: boolean;
}

/** Whether to ask for the match at all: never signed out, and otherwise
 * while some server has mercs, the player just launched, or is in one. */
export function shouldAskLive(state: LiveAskState): boolean {
	return state.signedIn && (state.busy || state.watching || state.inMatch);
}

/** How long to wait before asking again: often in a match, more often
 * between waves and in the minutes after a launch, and rarely while nothing
 * is on. */
export function livePollDelay(
	phase: LiveMatchPhase | null,
	watching: boolean
): number {
	if (phase) {
		return phase === "setup" ? SETUP_POLL_MS : LIVE_POLL_MS;
	}
	return watching ? LAUNCH_POLL_MS : IDLE_POLL_MS;
}

/**
 * Asks for the match now, again whenever the tab or window comes back into
 * view or the merc joins or leaves a server, and on the timer of
 * livePollDelay, until the returned function is called. A request that fails
 * or gets no answer in time shows nothing new, and the next one still comes.
 */
export function followLiveMatch(
	{ inMatch, watching }: Pick<LiveAskState, "inMatch" | "watching">,
	show: (match: LiveMatch | null) => void
): () => void {
	const controller = new AbortController();
	let timer: number | undefined;
	let phase: LiveMatchPhase | null = inMatch ? "wave" : null;
	let pending = false;
	async function refresh() {
		window.clearTimeout(timer);
		// The tab coming back fires both focus and visibilitychange.
		if (document.visibilityState === "hidden" || pending) {
			return;
		}
		pending = true;
		try {
			const response = await fetch(
				new URL("/api/renown/live", env.NEXT_PUBLIC_SERVER_URL),
				{
					cache: "no-store",
					credentials: "include",
					signal: limited(controller.signal),
				}
			);
			if (response.ok) {
				// An answer cut off halfway throws: it does not say the match
				// is over.
				const next = parseLiveMatch(await response.json());
				phase = next?.phase ?? null;
				show(next);
			} else if (response.status < 500) {
				// Signed out, or an API older than the live board.
				phase = null;
				show(null);
			}
		} catch {
			// The page is gone. The error's name does not tell: a browser can
			// say AbortError for the time limit too.
			if (controller.signal.aborted) {
				return;
			}
		} finally {
			pending = false;
		}
		timer = window.setTimeout(refresh, livePollDelay(phase, watching));
	}
	void refresh();
	document.addEventListener("visibilitychange", refresh);
	// Back from TF2: a click on the browser fires focus, not always a
	// visibility change.
	window.addEventListener("focus", refresh);
	const stopPresence = onPresenceChange(() => void refresh());
	return () => {
		controller.abort();
		window.clearTimeout(timer);
		document.removeEventListener("visibilitychange", refresh);
		window.removeEventListener("focus", refresh);
		stopPresence();
	};
}

/**
 * The signed-in player's current match, or null. It asks while
 * shouldAskLive says so (followLiveMatch). A failed request keeps the last
 * report on screen, and the board marks it as lost once it is old.
 */
export function useLiveMatch({
	busy,
	signedIn,
	watching,
}: Omit<LiveAskState, "inMatch">): LiveMatch | null {
	const [match, setMatch] = useState<LiveMatch | null>(null);
	const inMatch = match !== null;
	// A push that the merc joined a server asks at once, before the server
	// list shows anybody on it (presence-push.ts).
	const pushedIn = usePresenceInGame();
	const ask = shouldAskLive({
		busy: busy || pushedIn,
		inMatch,
		signedIn,
		watching,
	});
	useEffect(() => {
		if (!ask) {
			return;
		}
		// inMatch is read once per run: a match found or lost asks again.
		return followLiveMatch({ inMatch, watching }, setMatch);
	}, [ask, inMatch, watching]);
	return signedIn ? match : null;
}
