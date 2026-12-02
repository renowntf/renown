"use client";

// The match the signed-in player is in right now. Asked for only while some
// server has mercs on it: nobody can be in a match on an empty network.

import { env } from "@renown/env/web";
import type {
	LiveMatch,
	LiveMatchContract,
	LiveMatchExtraction,
	LiveMatchPhase,
	LiveMatchPlayer,
	TfClassId,
} from "@renown/game-data";
import { isPlaylistId, TF_CLASS_IDS } from "@renown/game-data";
import { useEffect, useState } from "react";

/** How often to ask while a match is on, and while waiting for one to start. */
const LIVE_POLL_MS = 5000;
const IDLE_POLL_MS = 20_000;

/** After this long without a report the board says the signal is lost. */
export const LIVE_LOST_AFTER_MS = 30_000;

const PHASES: readonly LiveMatchPhase[] = ["setup", "wave", "won", "lost"];

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

function count(value: unknown): number {
	return typeof value === "number" && Number.isFinite(value)
		? Math.max(0, Math.trunc(value))
		: 0;
}

function text(value: unknown): string | null {
	return typeof value === "string" && value.trim() ? value : null;
}

function parsePlayer(value: unknown, index: number): LiveMatchPlayer | null {
	if (!isRecord(value)) {
		return null;
	}
	const displayName = text(value.displayName);
	if (!displayName) {
		return null;
	}
	return {
		alive: value.alive !== false,
		avatarUrl: text(value.avatarUrl),
		classId: TF_CLASS_IDS.includes(value.classId as TfClassId)
			? (value.classId as TfClassId)
			: null,
		credits: count(value.credits),
		damage: count(value.damage),
		displayName,
		healing: count(value.healing),
		id: text(value.id) ?? `${index}:${displayName}`,
		isYou: value.isYou === true,
		seasonLevel:
			typeof value.seasonLevel === "number" ? count(value.seasonLevel) : null,
		support: count(value.support),
		tankDamage: count(value.tankDamage),
	};
}

function parseContract(value: unknown): LiveMatchContract | null {
	if (!isRecord(value)) {
		return null;
	}
	const id = text(value.id);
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
	const closesAt = text(value.closesAt);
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

/** Reads the API answer. Anything that is not a whole match counts as none. */
export function parseLiveMatch(value: unknown): LiveMatch | null {
	const match = isRecord(value) ? value.match : null;
	if (!isRecord(match)) {
		return null;
	}
	const mapId = text(match.mapId);
	const startedAt = text(match.startedAt);
	const updatedAt = text(match.updatedAt);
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
		connectAddress: text(match.connectAddress),
		contracts: Array.isArray(match.contracts)
			? match.contracts.flatMap((contract) => {
					const parsed = parseContract(contract);
					return parsed ? [parsed] : [];
				})
			: [],
		difficulty: text(match.difficulty),
		ducksEarned: count(match.ducksEarned),
		extraction: parseExtraction(match.extraction),
		haul: count(match.haul),
		mapId,
		maxPlayers: Math.max(players.length, count(match.maxPlayers)),
		missionTitle: text(match.missionTitle) ?? "",
		mode,
		phase: PHASES.includes(match.phase as LiveMatchPhase)
			? (match.phase as LiveMatchPhase)
			: "wave",
		players,
		playlistId: isPlaylistId(match.playlistId) ? match.playlistId : null,
		robotsLeft:
			typeof match.robotsLeft === "number" ? count(match.robotsLeft) : null,
		robotsTotal:
			typeof match.robotsTotal === "number" ? count(match.robotsTotal) : null,
		serverId: text(match.serverId) ?? "",
		serverLabel: text(match.serverLabel) ?? "",
		startedAt,
		updatedAt,
		wave: Math.max(1, count(match.wave)),
		waveStars: Array.isArray(match.waveStars)
			? match.waveStars.map((stars) => Math.min(5, count(stars)))
			: [],
		waves: typeof match.waves === "number" ? count(match.waves) || null : null,
		xpEarned: count(match.xpEarned),
	};
}

/**
 * The signed-in player's current match, or null. While `enabled` is false it
 * sends nothing. A failed request keeps the last report on screen, and the
 * board marks it as lost once it is old.
 */
export function useLiveMatch(enabled: boolean): LiveMatch | null {
	const [match, setMatch] = useState<LiveMatch | null>(null);
	useEffect(() => {
		if (!enabled) {
			return;
		}
		const controller = new AbortController();
		let timer: number | undefined;
		let live = false;
		async function refresh() {
			window.clearTimeout(timer);
			if (document.visibilityState === "hidden") {
				return;
			}
			try {
				const response = await fetch(
					new URL("/api/renown/live", env.NEXT_PUBLIC_SERVER_URL),
					{
						cache: "no-store",
						credentials: "include",
						signal: controller.signal,
					}
				);
				if (response.ok) {
					const next = parseLiveMatch(await response.json().catch(() => null));
					live = next !== null;
					setMatch(next);
				} else if (response.status < 500) {
					// Signed out, or an API older than the live board.
					live = false;
					setMatch(null);
				}
			} catch (error) {
				if (error instanceof Error && error.name === "AbortError") {
					return;
				}
			}
			timer = window.setTimeout(refresh, live ? LIVE_POLL_MS : IDLE_POLL_MS);
		}
		void refresh();
		document.addEventListener("visibilitychange", refresh);
		return () => {
			controller.abort();
			window.clearTimeout(timer);
			document.removeEventListener("visibilitychange", refresh);
		};
	}, [enabled]);
	return enabled ? match : null;
}
