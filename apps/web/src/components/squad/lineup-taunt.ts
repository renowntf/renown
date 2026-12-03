"use client";

// A taunt on a merc of the squad lineup. Whoever starts one (the home
// lobby's taunt bar today, a party member's taunt arriving from the server
// later) calls playLineupTaunt with the merc's key; the lineup that stands
// that merc plays it on its model (lineup-stage-taunts.ts).

import { useEffect, useRef } from "react";

import type { StageTaunt } from "./lineup-stage-taunts";

export interface LineupTaunt extends StageTaunt {
	/** The merc's key in the lineup: their Steam id, or "you". */
	mercKey: string;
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
