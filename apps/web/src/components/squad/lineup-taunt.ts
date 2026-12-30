"use client";

// A taunt on a merc of the squad lineup. Whoever starts one (the taunt bar, or
// a party member's taunt arriving from the server) calls playLineupTaunt with the merc's key; the lineup that stands
// that merc plays it on its model (lineup-stage-taunts.ts). A lineup also says
// here which of its mercs stand in 3D, so a taunt is offered only for a merc
// who can play it (useMercStanding).

import { useEffect, useId, useRef, useSyncExternalStore } from "react";

import type { PairHalves } from "./lineup-stage-pairs";
import type { StageTaunt } from "./lineup-stage-taunts";

export interface LineupTaunt extends StageTaunt {
	/** The merc's key in the lineup: their Steam id, or "you". */
	mercKey: string;
	/** The merc who joins it, for a taunt where the two touch. */
	partner?: { halves: PairHalves | null; mercKey: string };
}

const EVENT = "renown:lineup-taunt";

export function playLineupTaunt(taunt: LineupTaunt) {
	window.dispatchEvent(new CustomEvent<LineupTaunt>(EVENT, { detail: taunt }));
}

/** Calls `onTaunt` for every taunt started while the lineup is on screen. */
export function useLineupTaunts(onTaunt: (taunt: LineupTaunt) => void) {
	const latest = useRef(onTaunt);
	latest.current = onTaunt;
	useEffect(() => {
		const listen = (event: Event) =>
			latest.current((event as CustomEvent<LineupTaunt>).detail);
		window.addEventListener(EVENT, listen);
		return () => window.removeEventListener(EVENT, listen);
	}, []);
}

/** The keys of the mercs standing in 3D, by the lineup they stand in. */
const standing = new Map<string, readonly string[]>();
const watchers = new Set<() => void>();

function publishStanding(lineup: string, keys: readonly string[]) {
	if (keys.length > 0) {
		standing.set(lineup, keys);
	} else {
		standing.delete(lineup);
	}
	for (const watcher of watchers) {
		watcher();
	}
}

/** Says which mercs of a lineup stand in 3D now. */
export function usePublishStanding(keys: readonly string[]) {
	const lineup = useId();
	const list = JSON.stringify(keys);
	useEffect(() => {
		publishStanding(lineup, JSON.parse(list) as string[]);
	}, [lineup, list]);
	useEffect(() => () => publishStanding(lineup, []), [lineup]);
}

function watchStanding(watcher: () => void) {
	watchers.add(watcher);
	return () => {
		watchers.delete(watcher);
	};
}

/** Whether a merc stands in 3D on screen, so a taunt has a body to play on. */
export function useMercStanding(mercKey: string): boolean {
	return useSyncExternalStore(
		watchStanding,
		() => [...standing.values()].some((keys) => keys.includes(mercKey)),
		() => false
	);
}
