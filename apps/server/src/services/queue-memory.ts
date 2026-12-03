import { env } from "@renown/env/server";

import { isFresh } from "../lib/fresh";
import {
	BLOCK_MS,
	CHANGE_WINDOW_MS,
	DAY_MS,
	HOUR_MS,
	MEMORY,
	type QueueAnswer,
	queueTuning,
} from "./queue-model";

/** The times of a player's recent events that fall inside the window. */
function recentOf(
	memory: Map<string, number[]>,
	key: string,
	now: number,
	windowMs: number
): number[] {
	return (memory.get(key) ?? []).filter((at) => now - at < windowMs);
}

/** Notes one event for a player, dropping players with no recent events. */
function note(
	memory: Map<string, number[]>,
	key: string,
	now: number,
	windowMs: number
): void {
	if (memory.size >= MEMORY) {
		for (const [other, times] of memory) {
			if (times.every((at) => now - at >= windowMs)) {
				memory.delete(other);
			}
		}
	}
	memory.set(key, [...recentOf(memory, key, now, windowMs), now]);
}

/**
 * The limits on queue changes and server starts. The counts live in memory
 * and begin again when the process restarts.
 */
function makeLimits() {
	/** When each player joined, moved or left lately. */
	const changes = new Map<string, number[]>();
	/** When a server was started for each player in the last day. */
	const wakesBy = new Map<string, number[]>();
	/** When a server was started for anyone in the last day. */
	let wakes: number[] = [];

	return {
		/** Counts a join, move or leave. False when the player sends too many. */
		mayChange(steamId: string, now: number): boolean {
			if (
				recentOf(changes, steamId, now, CHANGE_WINDOW_MS).length >=
				queueTuning.changesPerWindow
			) {
				return false;
			}
			note(changes, steamId, now, CHANGE_WINDOW_MS);
			return true;
		},
		/** Whether a server may be started for this player now. */
		mayWakeFor(steamId: string, now: number): boolean {
			wakes = wakes.filter((at) => now - at < DAY_MS);
			if (wakes.length >= env.RENOWN_FLEET_DAILY_WAKES) {
				return false;
			}
			const mine = recentOf(wakesBy, steamId, now, DAY_MS);
			return (
				mine.length < queueTuning.playerWakesPerDay &&
				mine.filter((at) => now - at < HOUR_MS).length <
					queueTuning.playerWakesPerHour
			);
		},
		/** Counts a server started for this player. Answers the starts of the day. */
		noteWake(steamId: string, now: number): number {
			wakes.push(now);
			note(wakesBy, steamId, now, DAY_MS);
			return wakes.length;
		},
	};
}

/** The last answer given to each player, reused for a moment. */
function makeAnswers() {
	const answers = new Map<string, QueueAnswer>();
	return {
		/** Drops a player's answer, after their ticket changed. */
		forget(steamId: string): void {
			answers.delete(steamId);
		},
		/** The player's answer if it is fresh enough to reuse. */
		recent(steamId: string, now: number): QueueAnswer | undefined {
			const entry = answers.get(steamId);
			return entry && isFresh(entry.at, now, queueTuning.statusMs)
				? entry
				: undefined;
		},
		remember(steamId: string, now: number, answer: QueueAnswer): QueueAnswer {
			if (answers.size >= MEMORY) {
				for (const [key, entry] of answers) {
					if (!isFresh(entry.at, now, queueTuning.statusMs)) {
						answers.delete(key);
					}
				}
			}
			answers.set(steamId, answer);
			return answer;
		},
	};
}

/** The missions servers failed to load, which are not ordered from them again for a while. */
function makeBlocked() {
	/** `serverId:entryId` pairs that failed to load, and until when. */
	const blocked = new Map<string, number>();
	return {
		/** Notes that a server did not load a mission in time. */
		add(serverId: string, entryId: string, now: number): void {
			blocked.set(`${serverId}:${entryId}`, now + BLOCK_MS);
		},
		/** The `serverId:entryId` pairs blocked now. Drops the ones that ended. */
		current(now: number): Set<string> {
			for (const [key, until] of blocked) {
				if (until <= now) {
					blocked.delete(key);
				}
			}
			return new Set(blocked.keys());
		},
	};
}

/** Everything the queue keeps in memory between requests. */
export function makeQueueMemory() {
	return {
		answers: makeAnswers(),
		blocked: makeBlocked(),
		limits: makeLimits(),
	};
}
