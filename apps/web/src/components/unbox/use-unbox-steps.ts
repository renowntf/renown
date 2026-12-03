"use client";

// The steps of the full unbox, one timer at a time: the crate rattles (and
// keeps rattling while `holding`), bursts, deals the cards one by one with a
// longer beat after a rare one, then settles. With reduced motion it goes
// straight to the cards.

import { useEffect, useState } from "react";

import { prefersReducedMotion } from "@/lib/reduced-motion";

import { playSound } from "../sound";
import { bestOf, cardSound, isRare, type UnboxItem } from "./unbox-items";

// ---------- Timing, in milliseconds ----------

const SHAKE_MS = 900;
const SHAKE_RARE_MS = 1600;
/** From the lock popping to the first card. */
const BURST_MS = 640;
/** Between cards; after a rare one, a longer beat. */
const DEAL_MS = 420;
const DEAL_RARE_MS = 1000;
/** After the last card, before the buttons. */
const SETTLE_MS = 520;

export type Phase = "shake" | "hold" | "burst" | "deal" | "done";

/** Where the unbox is, and `skip` to show every card at once. */
export function useUnboxSteps(
	items: readonly UnboxItem[],
	holding: boolean
): { dealt: number; phase: Phase; skip: () => void } {
	const [phase, setPhase] = useState<Phase>("shake");
	const [dealt, setDealt] = useState(0);
	const best = bestOf(items);
	const rare = best ? isRare(best) : false;

	/** Every card out at once, with the best one's sound. */
	function dealAll() {
		setDealt(items.length);
		setPhase("done");
		if (best) {
			playSound(cardSound(best));
		}
	}

	// Start: rattle, or with reduced motion go straight to the cards.
	// biome-ignore lint/correctness/useExhaustiveDependencies: once, on open
	useEffect(() => {
		if (prefersReducedMotion()) {
			if (holding) {
				setPhase("hold");
			} else {
				dealAll();
			}
			return;
		}
		playSound("crate-shake");
	}, []);

	// The steps, one timer at a time.
	// biome-ignore lint/correctness/useExhaustiveDependencies: dealAll reads the same items and best
	useEffect(() => {
		let timer = 0;
		if (phase === "shake") {
			timer = window.setTimeout(
				() => setPhase("hold"),
				rare ? SHAKE_RARE_MS : SHAKE_MS
			);
		} else if (phase === "hold" && !holding) {
			if (prefersReducedMotion()) {
				dealAll();
			} else {
				playSound("crate-open");
				setPhase("burst");
			}
		} else if (phase === "burst") {
			timer = window.setTimeout(() => setPhase("deal"), BURST_MS);
		} else if (phase === "deal") {
			if (dealt < items.length) {
				const before = items[dealt - 1];
				const wait =
					dealt === 0 ? 0 : before && isRare(before) ? DEAL_RARE_MS : DEAL_MS;
				timer = window.setTimeout(() => {
					const item = items[dealt];
					if (item) {
						playSound(cardSound(item));
					}
					setDealt(dealt + 1);
				}, wait);
			} else {
				const last = items[items.length - 1];
				timer = window.setTimeout(
					() => setPhase("done"),
					last && isRare(last) ? SETTLE_MS * 2 : SETTLE_MS
				);
			}
		}
		return () => window.clearTimeout(timer);
	}, [best, dealt, holding, items, phase, rare]);

	function skip() {
		if (phase === "done" || holding) {
			return;
		}
		if (phase === "shake" || phase === "hold") {
			playSound("crate-open");
		}
		setDealt(items.length);
		setPhase("done");
	}

	return { dealt, phase, skip };
}
