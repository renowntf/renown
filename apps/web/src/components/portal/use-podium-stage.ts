// The 3D mercs of a staged podium: decides 3D or the merc's outline,
// starts three.js once the podium comes near the screen, and stands each
// classed place's merc up in its TF2 loadout (podium-stage.ts). Low
// performance mode (lib/low-perf) keeps the outline; turning it on or off
// decides again. When the browser takes the canvas back, the outlines stand in
// (lib/lost-3d.ts).

import type { TfClassId } from "@renown/game-data";
import type { RefObject } from "react";
import { useEffect, useMemo, useRef, useState } from "react";

import { useWatch3d } from "@/lib/lost-3d";
import { watchFrameRate } from "@/lib/low-perf/frame-watch";
import { mercComing } from "@/lib/merc-first";
import { hasWebGL, useLowPerf } from "@/lib/low-perf/store";
import { prefersReducedMotion } from "@/lib/reduced-motion";
import { startMercFiles } from "@/lib/tf-stage-renown/merc-files";

import { fetchPart } from "../shell/warm-later";
import {
	kitFiles,
	loadMercKit,
	lowPowerDevice,
	mercModelUrl,
} from "./merc-stage-kit";
import { firstThenRest } from "./podium-order";
import { type PodiumPlace, podiumClassOf } from "./podium-places";
import type { PodiumFigure, PodiumStage } from "./podium-stage";
import { useTfLoadouts } from "./use-tf-loadouts";

/** True where the merc's outline should stand in for the 3D mercs. */
function wantsFlat(): boolean {
	return lowPowerDevice() || !hasWebGL();
}

/** The files of the stage's own code and three.js. */
const stageFiles = () => Promise.all([import("./podium-stage"), kitFiles()]);

/** Fetches the 3D code of a podium whose names are still on their way, so the
 * mercs do not wait for it after them. Fetched only: running it holds the
 * page (#322). */
export function usePodiumCodeAhead(): void {
	useEffect(() => {
		if (!wantsFlat()) {
			fetchPart(stageFiles).catch(() => undefined);
		}
	}, []);
}

const NOTHING_DRAWN: ReadonlySet<number> = new Set();

export type PodiumMode = "wait" | "3d" | "flat";

/**
 * The 3D mercs of a staged podium: decides 3D or the outline, starts
 * three.js near the screen, and stands each classed place's merc up in its
 * TF2 loadout. Answers the places whose merc is drawn.
 */
export function usePodiumStage(
	staged: boolean,
	places: readonly (PodiumPlace | null)[],
	setRef: RefObject<HTMLDivElement | null>,
	canvasRef: RefObject<HTMLCanvasElement | null>,
	zones: RefObject<(HTMLSpanElement | null)[]>
): { drawn: ReadonlySet<number>; live: boolean; mode: PodiumMode } {
	const [mode, setMode] = useState<PodiumMode>("wait");
	const [drawn, setDrawn] = useState<ReadonlySet<number>>(NOTHING_DRAWN);
	const [stageVersion, setStageVersion] = useState(0);
	const stageRef = useRef<PodiumStage | null>(null);
	// Low performance mode switched: decide 3D or flat again.
	const lowPerf = useLowPerf().on;
	const watch = useWatch3d();
	const [decidedFor, setDecidedFor] = useState(lowPerf);
	if (decidedFor !== lowPerf) {
		setDecidedFor(lowPerf);
		setMode("wait");
	}

	const mercs = places.map((place) => {
		const classId = podiumClassOf(place);
		return classId && place
			? { classId, steamId: place.steamId ?? null }
			: null;
	});
	const loadouts = useTfLoadouts(mercs.map((merc) => merc?.steamId));
	// The scene changes only when a class or an outfit does, not on every
	// new array of places with the same mercs in it.
	const figureKey = JSON.stringify(
		mercs.map((merc) =>
			merc
				? [
						merc.classId,
						(merc.steamId &&
							loadouts.get(merc.steamId)?.classes[merc.classId]) ||
							[],
					]
				: null
		)
	);
	const figures: readonly PodiumFigure[] = useMemo(() => {
		const list = JSON.parse(figureKey) as (
			| [TfClassId, PodiumFigure["loadout"]]
			| null
		)[];
		return list.flatMap((entry, index) =>
			entry
				? [{ classId: entry[0], loadout: entry[1], place: index as 0 | 1 | 2 }]
				: []
		);
	}, [figureKey]);

	// Decide, and start three.js only once the podium comes near the screen.
	useEffect(() => {
		const set = setRef.current;
		if (!(staged && set) || mode !== "wait") {
			return;
		}
		if (lowPerf || wantsFlat()) {
			setMode("flat");
			return;
		}
		const watch = new IntersectionObserver(
			(entries) => {
				if (entries.some((entry) => entry.isIntersecting)) {
					watch.disconnect();
					setMode("3d");
				}
			},
			{ rootMargin: "240px" }
		);
		watch.observe(set);
		return () => watch.disconnect();
	}, [staged, mode, setRef, lowPerf]);

	const live = staged && mode === "3d";
	useEffect(() => {
		const canvas = canvasRef.current;
		if (!(live && canvas)) {
			return;
		}
		let cancelled = false;
		const arrived = mercComing();
		// Flat takes the canvas away, and the cleanup below the stage.
		const unwatch = watch(
			canvas,
			() => {
				cancelled = true;
				setMode("flat");
			},
			() => setMode("3d")
		);
		const reducedMotion = prefersReducedMotion();
		// The stage's own code comes with three.js, not with the page.
		Promise.all([loadMercKit(), import("./podium-stage")])
			.then(([kit, { createPodiumStage }]) =>
				createPodiumStage({
					canvas,
					kit,
					modelUrl: mercModelUrl,
					onDrawn: (done) => {
						if (cancelled) {
							return;
						}
						setDrawn(done);
						// Timed with a merc on it, not while it is empty.
						if (done.size > 0) {
							arrived();
							watchFrameRate("podium");
						}
					},
					reducedMotion,
					zone: (place) => zones.current[place] ?? null,
				})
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
			setDrawn(NOTHING_DRAWN);
		};
	}, [live, canvasRef, zones, watch]);

	// The mercs' files start while the stage itself is still on its way.
	useEffect(() => {
		if (!live) {
			return;
		}
		const files = new AbortController();
		firstThenRest(figures, async (figure) => {
			if (!files.signal.aborted) {
				await startMercFiles(
					mercModelUrl(figure.classId),
					figure,
					files.signal
				);
			}
		});
		return () => files.abort();
	}, [live, figures]);

	useEffect(() => {
		if (stageVersion > 0) {
			stageRef.current?.setFigures(figures);
		}
	}, [stageVersion, figures]);

	// The fonts can land after the stage measured the plinths.
	useEffect(() => {
		if (stageVersion === 0 || !document.fonts) {
			return;
		}
		let on = true;
		document.fonts.ready.then(() => {
			if (on) {
				stageRef.current?.relayout();
			}
		});
		return () => {
			on = false;
		};
	}, [stageVersion]);

	return { drawn: live ? drawn : NOTHING_DRAWN, live, mode };
}
