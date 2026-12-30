// The season pass sheet's moving parts: the picked cell, the level-up notice
// once per level gained, and the track kept centred on your level.

import type { BattlePassTrack } from "@renown/game-data";
import { useBackState } from "@renown/ui/hooks/use-back";
import { useEffect, useRef, useState } from "react";

import { playSound } from "../sound";
import type { SeasonPassSource } from "../use-season-pass";

export interface Selection {
	level: number;
	track: BattlePassTrack;
}

const SEEN_KEY = "renown.pass-seen.";

/** The picked cell. Until the merc picks one, the next level up is the one
 * described. */
export function usePassSelection(
	level: number | null,
	levels: number
): [Selection, (selection: Selection) => void] {
	// The merc's own pick comes back on Back, Forward and reload.
	const [picked, setPicked] = useBackState<Selection | null>("pass:pick", null);
	const selected = picked ?? {
		level: Math.min(levels, (level ?? 0) + 1),
		track: "free",
	};
	return [selected, setPicked];
}

/** A level this merc gained since their last look on this device gets the
 * level-up sound, once. Only on the pass API's answer. */
export function useLevelUp(
	level: number | null,
	seasonId: string,
	source: SeasonPassSource,
	steamId: string | null
): number | null {
	const [levelUp, setLevelUp] = useState<number | null>(null);
	useEffect(() => {
		if (level === null || source !== "api" || steamId === null) {
			return;
		}
		const key = `${SEEN_KEY}${seasonId}.${steamId}`;
		let seen = 0;
		try {
			seen = Number(window.localStorage.getItem(key) ?? 0) || 0;
			window.localStorage.setItem(key, String(level));
		} catch {
			return;
		}
		if (seen > 0 && level > seen) {
			setLevelUp(level);
			playSound("level-up");
		}
	}, [level, seasonId, source, steamId]);
	return levelUp;
}

/** Your level in the middle of the track (the top of the list on a phone),
 * and a nudge a screen's width earlier or later. */
export function useTrackScroll(
	level: number | null,
	seasonId: string,
	reduced: boolean
) {
	const track = useRef<HTMLOListElement>(null);
	const centred = useRef<string | null>(null);
	useEffect(() => {
		const list = track.current;
		const target = level ?? 1;
		const key = `${seasonId}:${target}`;
		if (!list || centred.current === key) {
			return;
		}
		centred.current = key;
		const node = list.querySelector<HTMLElement>(`[data-level="${target}"]`);
		if (!node) {
			return;
		}
		// The list scrolls inside itself either way (sideways on a wide screen,
		// down on a phone), so the sheet around it stays where it is.
		const behavior: ScrollBehavior = reduced ? "auto" : "smooth";
		if (list.scrollWidth > list.clientWidth + 4) {
			list.scrollTo({
				behavior,
				left: node.offsetLeft - (list.clientWidth - node.clientWidth) / 2,
			});
		} else if (list.scrollHeight > list.clientHeight + 4) {
			list.scrollTo({
				behavior,
				top: node.offsetTop - (list.clientHeight - node.clientHeight) / 2,
			});
		}
	}, [level, seasonId, reduced]);

	function nudge(direction: -1 | 1) {
		const list = track.current;
		if (list) {
			list.scrollBy({
				behavior: reduced ? "auto" : "smooth",
				left: direction * list.clientWidth * 0.8,
			});
		}
	}
	return { nudge, track };
}
