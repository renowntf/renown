// The live board's sounds, like the match's own HUD: a chime when the board
// first shows, then one sound per piece of news.

import type { LiveMatch } from "@renown/game-data";
import { useEffect, useRef } from "react";

import { playSound, type SoundId } from "../sound";

export interface HeardState {
	/** The Expedition's Teleporter is open. */
	extraction: boolean;
	lost: boolean;
	paid: ReadonlySet<string>;
	phase: LiveMatch["phase"];
	wave: number;
}

/** The one sound for what changed since the last report, loudest news first,
 * so a report that clears a wave and pays a contract does not play both. */
export function newsSound(
	before: HeardState,
	after: HeardState
): SoundId | null {
	if (after.lost && !before.lost) {
		return "notify";
	}
	if (after.phase !== before.phase) {
		if (after.phase === "won") {
			return "level-up";
		}
		if (after.phase === "lost") {
			return "error";
		}
	}
	// The way out opens for a minute: it is the news of that report.
	if (after.extraction && !before.extraction) {
		return "notify";
	}
	if ([...after.paid].some((id) => !before.paid.has(id))) {
		return "medal";
	}
	// Only a cleared wave raises the number: after a lost one the squad is
	// back in setup for the same wave.
	return after.wave > before.wave ? "xp" : null;
}

/** Nothing plays for a report that only moves numbers. */
export function useMatchSounds(heard: HeardState, enabled = true) {
	const last = useRef<HeardState | null>(null);
	useEffect(() => {
		if (!enabled) {
			return;
		}
		const before = last.current;
		last.current = heard;
		const id = before ? newsSound(before, heard) : "notify";
		if (id) {
			playSound(id);
		}
	}, [enabled, heard]);
}
