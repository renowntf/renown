"use client";

// The squad lineup's canvas (squad-lineup.tsx): whether it draws in 3D at
// all, three.js started only once the lineup comes near the screen, the
// stage (lineup-stage.ts) given the mercs to stand up, and the taunts and
// the victory taunt played on their models. Low performance mode (lib/
// low-perf) keeps it flat, and turning the mode on or off redecides.

import { type RefObject, useEffect, useRef, useState } from "react";

import { watchFrameRate } from "@/lib/low-perf/frame-watch";
import { useLowPerf } from "@/lib/low-perf/store";
import { prefersReducedMotion } from "@/lib/reduced-motion";
import type { Column } from "./lineup-columns";
import { phoneLayout, whenPhoneFree } from "./lineup-later";
import { wantsFlat } from "./lineup-parts";
import { FEET_GAP } from "./lineup-room";
import {
	createLineupStage,
	type LineupStage,
	type StageFigure,
} from "./lineup-stage";
import { type LineupTaunt, useLineupTaunts } from "./lineup-taunt";

export const NO_COLUMNS: ReadonlySet<number> = new Set();

/** The lineup's canvas and the stage on it: the mercs drawn so far, and
 * whether it is still waiting, drawing in 3D or flat. */
export function useLineupCanvas({
	band,
	columns,
	figuresKey,
	later = false,
	loadoutsSettled,
	maxColumnPx,
	perRow,
	rankLiftPx,
	setRef,
	victory,
}: {
	/** The floor in front of each row, in pixels (lineup-room.ts). */
	band: number;
	columns: readonly Column[];
	/** The figures to stand up, as JSON: the stage rebuilds when it changes. */
	figuresKey: string;
	/** The home lobby: on a phone the models wait for the page to be used
	 * or quiet (lineup-later.ts), and the outlines stand in meanwhile. */
	later?: boolean;
	/** The loadouts are in, or the lineup has waited long enough. */
	loadoutsSettled: boolean;
	maxColumnPx: number;
	perRow: number;
	rankLiftPx: number;
	setRef: RefObject<HTMLDivElement | null>;
	victory: LineupTaunt | null;
}) {
	const canvasRef = useRef<HTMLCanvasElement>(null);
	const stageRef = useRef<LineupStage | null>(null);
	const [mode, setMode] = useState<"wait" | "3d" | "flat">("wait");
	const [stageVersion, setStageVersion] = useState(0);
	const [drawn, setDrawn] = useState<ReadonlySet<number>>(NO_COLUMNS);
	// Whether the stage has finished drawing the mercs it was given. Until
	// then a merc's place stays empty; only a model that could not be drawn
	// shows its class outline.
	const [settled, setSettled] = useState(false);
	// On a phone's home lobby the outlines stand until each model is drawn,
	// so the squad is never an empty floor while three.js waits and loads.
	const [outlined, setOutlined] = useState(false);
	const lowPerf = useLowPerf().on;

	// Decide, and start three.js only once the lineup comes near the screen.
	useEffect(() => {
		const set = setRef.current;
		if (!set) {
			return;
		}
		if (lowPerf || wantsFlat()) {
			setMode("flat");
			return;
		}
		let stopWaiting: () => void = () => undefined;
		if (later && phoneLayout()) {
			setOutlined(true);
		}
		const watch = new IntersectionObserver(
			(entries) => {
				if (entries.some((entry) => entry.isIntersecting)) {
					watch.disconnect();
					if (later) {
						stopWaiting = whenPhoneFree(() => setMode("3d"));
					} else {
						setMode("3d");
					}
				}
			},
			{ rootMargin: "200px" }
		);
		watch.observe(set);
		return () => {
			watch.disconnect();
			stopWaiting();
		};
	}, [setRef, later, lowPerf]);

	useEffect(() => {
		const canvas = canvasRef.current;
		if (mode !== "3d" || !canvas) {
			return;
		}
		let cancelled = false;
		const reducedMotion = prefersReducedMotion();
		createLineupStage(canvas, reducedMotion)
			.then((stage) => {
				if (cancelled) {
					stage.dispose();
					return;
				}
				stageRef.current = stage;
				setStageVersion((version) => version + 1);
				watchFrameRate();
			})
			.catch(() => {
				if (!cancelled) {
					setMode("flat");
				}
			});
		return () => {
			cancelled = true;
			stageRef.current?.dispose();
			stageRef.current = null;
		};
	}, [mode]);

	useEffect(() => {
		const stage = stageRef.current;
		if (!stage || stageVersion === 0 || !loadoutsSettled) {
			return;
		}
		let live = true;
		setSettled(false);
		stage
			.setFigures(JSON.parse(figuresKey) as StageFigure[], {
				feetPx: band + FEET_GAP,
				maxColumnPx,
				perRow,
				rankLiftPx,
			})
			.then((done) => {
				if (live) {
					setDrawn(new Set(done));
					setSettled(true);
				}
			})
			.catch(() => {
				if (live) {
					setDrawn(NO_COLUMNS);
					setSettled(true);
				}
			});
		return () => {
			live = false;
		};
	}, [
		stageVersion,
		figuresKey,
		perRow,
		maxColumnPx,
		band,
		rankLiftPx,
		loadoutsSettled,
	]);

	// A taunt started for one of these mercs plays on their model.
	useLineupTaunts((taunt) => {
		const column = columns.findIndex(
			(entry) => entry.kind === "merc" && entry.merc.key === taunt.mercKey
		);
		if (column >= 0) {
			void stageRef.current?.playTaunt(column, taunt);
		}
	});

	// The victory taunt: once, when its merc has been drawn.
	const victoryPlayed = useRef(false);
	useEffect(() => {
		if (!victory || victoryPlayed.current) {
			return;
		}
		const column = columns.findIndex(
			(entry) => entry.kind === "merc" && entry.merc.key === victory.mercKey
		);
		if (column >= 0 && drawn.has(column)) {
			victoryPlayed.current = true;
			void stageRef.current?.playTaunt(column, victory);
		}
	}, [victory, drawn, columns]);

	return {
		canvasRef,
		drawn,
		mode,
		settled: settled || outlined,
		stageRef,
		stageVersion,
	};
}
