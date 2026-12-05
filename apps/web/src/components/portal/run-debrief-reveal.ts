"use client";

// The debrief's reveal: the steps it plays in order (objectives, the
// completion bonus, then every merc's crates and total, then the reader's
// take), how long each holds and what it sounds like, and the hooks that
// play them one at a time and count numbers up.

import type { DebriefMerc, RunDebrief } from "@renown/game-data";
import { debriefRevealOrder } from "@renown/game-data";
import { useEffect, useMemo, useRef, useState } from "react";

import type { SoundId } from "../sound";
import { playSound } from "../sound";
import { lootHold, lootOrder } from "./run-debrief-looks";

export type Step =
	| { kind: "goal"; goal: number }
	| { kind: "completion" }
	| { kind: "merc"; merc: number }
	| { kind: "drop"; drop: number; merc: number }
	| { kind: "total"; merc: number }
	| { kind: "you" };

/** How long each step holds before the next, in milliseconds. */
function holdOf(
	step: Step,
	debrief: RunDebrief,
	order: readonly DebriefMerc[]
) {
	switch (step.kind) {
		case "goal":
			return 700;
		case "completion":
			return 1000;
		case "merc":
			// The tab changes and the ticket tears before the first crate.
			return 700;
		case "drop": {
			// As the Mann Up loot screen: a common crate smashes at once, a
			// rare one burns its fuse, an ultra rare one plays it all out.
			const drop = order[step.merc]?.drops[step.drop];
			return drop ? lootHold(drop) : 450;
		}
		case "total":
			// The game rests on a merc's last item before the next tab.
			return order[step.merc]?.you ? 2400 : 1600;
		default:
			return debrief.goals.length > 0 ? 300 : 0;
	}
}

function soundOf(
	step: Step,
	debrief: RunDebrief,
	order: readonly DebriefMerc[]
): SoundId | null {
	switch (step.kind) {
		case "goal":
			return debrief.goals[step.goal]?.met ? "medal" : "locked";
		case "completion":
			return "xp";
		case "drop":
			// The crate plays its own sounds as it pops (dropCue).
			return null;
		case "total":
			return order[step.merc]?.you ? "xp" : null;
		case "you":
			return debrief.pass &&
				debrief.pass.after.level > debrief.pass.before.level
				? "level-up"
				: null;
		default:
			return null;
	}
}

function buildSteps(
	debrief: RunDebrief,
	order: readonly DebriefMerc[]
): readonly Step[] {
	const steps: Step[] = debrief.goals.map((_, goal) => ({
		goal,
		kind: "goal",
	}));
	if (debrief.completion) {
		steps.push({ kind: "completion" });
	}
	order.forEach((merc, index) => {
		steps.push({ kind: "merc", merc: index });
		// In the order the loot panel lays them out: run loot, then the squad
		// surplus, then the completion bonus.
		for (const drop of lootOrder(merc.drops)) {
			steps.push({ drop, kind: "drop", merc: index });
		}
		steps.push({ kind: "total", merc: index });
	});
	steps.push({ kind: "you" });
	return steps;
}

export function sameStep(a: Step, b: Step): boolean {
	return JSON.stringify(a) === JSON.stringify(b);
}

function prefersLessMotion(): boolean {
	return (
		typeof window !== "undefined" &&
		window.matchMedia("(prefers-reduced-motion: reduce)").matches
	);
}

/** Plays the debrief's steps one at a time after the verdict stamp lands. */
export function useDebriefReveal(debrief: RunDebrief): {
	done: boolean;
	isShown: (step: Step) => boolean;
	/** The step that just played, or null once all are shown. */
	latest: Step | null;
	order: readonly DebriefMerc[];
	showAll: () => void;
} {
	const order = useMemo(() => debriefRevealOrder(debrief.squad), [debrief]);
	const steps = useMemo(() => buildSteps(debrief, order), [debrief, order]);
	const [shown, setShown] = useState(0);
	const done = shown >= steps.length;
	const timer = useRef<number | null>(null);

	// The reveal: one step at a time after the verdict stamp lands.
	useEffect(() => {
		if (prefersLessMotion()) {
			setShown(steps.length);
			return;
		}
		if (shown >= steps.length) {
			return;
		}
		const previous = steps[shown - 1];
		const wait =
			shown === 0 ? 1100 : previous ? holdOf(previous, debrief, order) : 300;
		timer.current = window.setTimeout(() => {
			const step = steps[shown];
			const sound = step ? soundOf(step, debrief, order) : null;
			if (sound) {
				playSound(sound);
			}
			setShown(shown + 1);
		}, wait);
		return () => {
			if (timer.current !== null) {
				window.clearTimeout(timer.current);
			}
		};
	}, [debrief, order, shown, steps]);

	function isShown(step: Step): boolean {
		const index = steps.findIndex((entry) => sameStep(entry, step));
		return index !== -1 && index < shown;
	}

	return {
		done,
		isShown,
		latest: done ? null : (steps[shown - 1] ?? null),
		order,
		showAll: () => setShown(steps.length),
	};
}

/** A number that counts up to its value once `run` turns true. */
export function useCountUp(
	value: number,
	run: boolean,
	durationMs = 900
): number {
	const [shown, setShown] = useState(0);
	useEffect(() => {
		if (!run) {
			setShown(0);
			return;
		}
		if (prefersLessMotion()) {
			setShown(value);
			return;
		}
		const start = performance.now();
		let frame = 0;
		const tick = (now: number) => {
			const t = Math.min(1, (now - start) / durationMs);
			setShown(Math.round(value * (1 - (1 - t) ** 3)));
			if (t < 1) {
				frame = requestAnimationFrame(tick);
			}
		};
		frame = requestAnimationFrame(tick);
		return () => cancelAnimationFrame(frame);
	}, [durationMs, run, value]);
	return shown;
}
