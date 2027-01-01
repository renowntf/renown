"use client";

// The squad lineup's canvas (squad-lineup.tsx): whether it draws in 3D at
// all, three.js started only once the lineup comes near the screen, the
// stage (lineup-stage.ts) given the mercs to stand up, and the taunts and
// the victory taunts played on their models. Low performance mode (lib/
// low-perf) keeps it flat, and turning the mode on or off redecides. When the
// browser takes the canvas back, the outlines stand in (lib/lost-3d.ts).

import { type RefObject, useEffect, useRef, useState } from "react";

import { useWatch3d } from "@/lib/lost-3d";
import { watchFrameRate } from "@/lib/low-perf/frame-watch";
import { mercComing } from "@/lib/merc-first";
import { useLowPerf } from "@/lib/low-perf/store";
import { prefersReducedMotion } from "@/lib/reduced-motion";
import { startMercFiles } from "@/lib/tf-stage-renown/merc-files";

import { loadMercKit, mercModelUrl } from "../portal/merc-stage-kit";
import { fetchPart } from "../shell/warm-later";
import type { Column } from "./lineup-columns";
import { whenPhoneFree } from "./lineup-later";
import { wantsFlat } from "./lineup-parts";
import { FEET_GAP } from "./lineup-room";
import type { LineupStage, StageFigure } from "./lineup-stage";
import {
	type LineupTaunt,
	useLineupTaunts,
	usePublishStanding,
} from "./lineup-taunt";
import { poseFile } from "./poses";

/** The stage's own code and three.js: not with the page, and once. */
const loadStageCode = () =>
	Promise.all([import("./lineup-stage"), loadMercKit()]);

/** The files of that code: lib/tf-stage/kit.ts asks for the same ones. */
const stageFiles = () =>
	Promise.all([
		import("./lineup-stage"),
		import("three"),
		import("three/examples/jsm/loaders/GLTFLoader.js"),
		import("three/examples/jsm/libs/meshopt_decoder.module.js"),
		import("three/examples/jsm/utils/SkeletonUtils.js"),
		import("three/examples/jsm/environments/RoomEnvironment.js"),
		import("three/examples/jsm/effects/OutlineEffect.js"),
		import("three/examples/jsm/controls/OrbitControls.js"),
	]);

export const NO_COLUMNS: ReadonlySet<number> = new Set();
const NO_KEYS: readonly string[] = [];

/** The lineup's canvas and the stage on it: the mercs drawn so far, and
 * whether it is still waiting, drawing in 3D or flat. A merc not drawn yet
 * stands as their class's outline (class-shape.tsx), at every size, so the
 * squad is never an empty floor while three.js waits and loads. */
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
	 * or quiet (lineup-later.ts). */
	later?: boolean;
	/** The loadouts are in, or the lineup has waited long enough. */
	loadoutsSettled: boolean;
	maxColumnPx: number;
	perRow: number;
	rankLiftPx: number;
	setRef: RefObject<HTMLDivElement | null>;
	victory: readonly LineupTaunt[];
}) {
	const canvasRef = useRef<HTMLCanvasElement>(null);
	const stageRef = useRef<LineupStage | null>(null);
	// Told once the squad stands: what waits for it goes on (lib/merc-first).
	const arrivedRef = useRef<() => void>(() => undefined);
	const [mode, setMode] = useState<"wait" | "3d" | "flat">("wait");
	// The mercs' files may come down: on a phone before the stage does.
	const [filesWanted, setFilesWanted] = useState(false);
	const [stageVersion, setStageVersion] = useState(0);
	const [drawn, setDrawn] = useState<ReadonlySet<number>>(NO_COLUMNS);
	const lowPerf = useLowPerf().on;
	const watch = useWatch3d();

	// Decide, and start three.js only once the lineup comes near the screen.
	useEffect(() => {
		const set = setRef.current;
		if (!set) {
			return;
		}
		if (lowPerf || wantsFlat()) {
			setFilesWanted(false);
			setMode("flat");
			return;
		}
		let stopWaiting: () => void = () => undefined;
		const watch = new IntersectionObserver(
			(entries) => {
				if (entries.some((entry) => entry.isIntersecting)) {
					watch.disconnect();
					if (later) {
						stopWaiting = whenPhoneFree(
							() => setMode("3d"),
							() => setFilesWanted(true)
						);
					} else {
						setFilesWanted(true);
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
		const arrived = mercComing();
		arrivedRef.current = arrived;
		const unwatch = watch(
			canvas,
			() => {
				cancelled = true;
				stageRef.current?.dispose();
				stageRef.current = null;
				setDrawn(NO_COLUMNS);
				setMode("flat");
			},
			() => setMode("3d")
		);
		const reducedMotion = prefersReducedMotion();
		loadStageCode()
			.then(([{ createLineupStage }]) =>
				createLineupStage(canvas, reducedMotion)
			)
			.then((stage) => {
				if (cancelled) {
					stage.dispose();
					return;
				}
				stageRef.current = stage;
				setStageVersion((version) => version + 1);
			})
			.catch(() => {
				if (!cancelled) {
					setMode("flat");
				}
			});
		return () => {
			cancelled = true;
			arrived();
			unwatch();
			stageRef.current?.dispose();
			stageRef.current = null;
		};
	}, [mode, watch]);

	// On a phone the code is in the browser when the wait is over, like the
	// mercs' files. Fetched only: running it holds the page (#322).
	useEffect(() => {
		if (filesWanted && later) {
			fetchPart(stageFiles).catch(() => undefined);
		}
	}, [filesWanted, later]);

	// The mercs' files start while the stage itself is still on its way.
	useEffect(() => {
		if (!(filesWanted && loadoutsSettled)) {
			return;
		}
		const files = new AbortController();
		for (const figure of JSON.parse(figuresKey) as StageFigure[]) {
			const { classId, poseId } = figure;
			startMercFiles(
				mercModelUrl(classId),
				{ ...figure, poseFile: poseFile(poseId, classId) },
				files.signal
			);
		}
		return () => files.abort();
	}, [filesWanted, figuresKey, loadoutsSettled]);

	useEffect(() => {
		const stage = stageRef.current;
		if (!stage || stageVersion === 0 || !loadoutsSettled) {
			return;
		}
		let live = true;
		const show = (done: readonly number[]) => {
			if (live) {
				setDrawn(new Set(done));
			}
		};
		stage
			.setFigures(
				JSON.parse(figuresKey) as StageFigure[],
				{ feetPx: band + FEET_GAP, maxColumnPx, perRow, rankLiftPx },
				show
			)
			.then((done) => {
				show(done);
				if (live) {
					arrivedRef.current();
				}
				// Timed with the mercs on it: the empty stage, ready seconds
				// before them, is quick on any phone.
				if (done.length > 0) {
					watchFrameRate("squad");
				}
			})
			.catch(() => {
				if (live) {
					arrivedRef.current();
					setDrawn(NO_COLUMNS);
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

	// The mercs who stand in 3D can taunt: the taunt button waits for that.
	usePublishStanding(
		mode === "3d"
			? columns.flatMap((entry, index) =>
					entry.kind === "merc" && drawn.has(index) ? [entry.merc.key] : []
				)
			: NO_KEYS
	);

	// A taunt started for one of these mercs plays on their model.
	useLineupTaunts((taunt) => {
		const columnOf = (key: string) =>
			columns.findIndex(
				(entry) => entry.kind === "merc" && entry.merc.key === key
			);
		const column = columnOf(taunt.mercKey);
		if (taunt.partner) {
			const { halves, mercKey } = taunt.partner;
			void stageRef.current?.playPair(column, columnOf(mercKey), {
				halves,
				opening: taunt,
			});
		} else if (column >= 0) {
			void stageRef.current?.playTaunt(column, taunt);
		}
	});

	// The victory taunts: each once, when its merc has been drawn.
	const victoryPlayed = useRef(new Set<string>());
	useEffect(() => {
		for (const taunt of victory) {
			const column = columns.findIndex(
				(entry) => entry.kind === "merc" && entry.merc.key === taunt.mercKey
			);
			if (
				column >= 0 &&
				drawn.has(column) &&
				!victoryPlayed.current.has(taunt.mercKey)
			) {
				victoryPlayed.current.add(taunt.mercKey);
				void stageRef.current?.playTaunt(column, taunt);
			}
		}
	}, [victory, drawn, columns]);

	return { canvasRef, drawn, mode, stageRef, stageVersion };
}
