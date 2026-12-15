// Between two waves: who has readied up, who the squad waits for, and how
// long until the next wave starts, as TF2's own ready panel shows it. Pure.
// A game server older than these says nothing, and the board then shows
// nothing rather than a guess.

import type { LiveMatch } from "@renown/game-data";

import { boardName } from "./live-board-rules";
import { isDeployed } from "./live-standing";

export interface ReadyUp {
	ready: number;
	total: number;
	/** Names of the mercs not ready yet, in squad order. */
	waiting: readonly string[];
}

/** How many names the line spells out before it counts the rest. */
const NAMES_SHOWN = 2;

/** The squad's ready count between waves, or null when nobody said. A bot
 * and a merc still on the team screen do not ready up. */
export function readyUp(
	match: Pick<LiveMatch, "phase" | "players">
): ReadyUp | null {
	if (match.phase !== "setup") {
		return null;
	}
	const mercs = match.players.filter(
		(player) =>
			!player.bot && isDeployed(player) && typeof player.ready === "boolean"
	);
	if (mercs.length === 0) {
		return null;
	}
	const waiting = mercs.filter((player) => !player.ready).map(boardName);
	return {
		ready: mercs.length - waiting.length,
		total: mercs.length,
		waiting,
	};
}

/** Who the squad waits for: "Waiting for Ana, Bo and 2 more". */
export function waitingLine({ waiting }: Pick<ReadyUp, "waiting">): string {
	if (waiting.length === 0) {
		return "Everyone is ready";
	}
	const named = waiting.slice(0, NAMES_SHOWN);
	const more = waiting.length - named.length;
	const list = more > 0 ? [...named, `${more} more`] : named;
	const last = list.at(-1);
	return `Waiting for ${
		list.length > 1 ? `${list.slice(0, -1).join(", ")} and ${last}` : last
	}`;
}

/** Seconds until the next wave starts, or null while nothing counts down. */
export function waveCountdown(
	match: Pick<LiveMatch, "phase" | "waveStartsAt">,
	now: number
): number | null {
	if (match.phase !== "setup" || !match.waveStartsAt) {
		return null;
	}
	const left = Math.ceil((Date.parse(match.waveStartsAt) - now) / 1000);
	return left > 0 ? left : null;
}
