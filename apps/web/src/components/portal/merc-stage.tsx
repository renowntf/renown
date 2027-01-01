"use client";

// The merc on the loadout card, in 3D: the class's own TF2 model playing its
// idle. Given a TF2 loadout, the merc wears it instead (hats, miscs and the
// held weapon, dressed by titan.tf's stage, lib/tf-stage) and stands in TF2's
// own stand pose for that weapon, breathing. A robot comes with its own
// model and its popfile loadout, and is built the same way in BLU
// (lib/tf-stage-renown/robot). Drag to turn it, click to spin it once; on
// the loadout the wheel or a right drag zooms, a middle drag pans, two fingers
// pinch and pan, and a double click resets (merc-stage-view).
// three.js loads only here, after the card is on screen. Until the model is
// ready, or when the device has no WebGL, the class's outline stands in its
// place (squad/class-shape.tsx), or a robot's own picture; so it does in low
// performance mode, where three.js is not even loaded, and when
// the browser takes the WebGL context back (merc-stage-run.ts). A model file
// that does not download is tried a few times (lib/model-load); if it never
// comes, the outline stays with a "Load 3D" button (merc-stage-retry).
// As a profile picture (`bust`) it shows his head and shoulders, still unless
// his pose moves, with nothing in his place: the picture under him waits
// (cosmetics/merc-picture.tsx).
// The scene itself is merc-stage-scene.ts, whose code also loads only when a
// stage is built: a page with a merc on it does not wait for it.

import type {
	MvmRobotPreview,
	TfClassId,
	TfClassLoadout,
} from "@renown/game-data";
import Image from "next/image";
import { useEffect, useMemo, useRef, useState } from "react";

import { watchFrameRate } from "@/lib/low-perf/frame-watch";
import { mercComing } from "@/lib/merc-first";
import { hasWebGL, lowPerfOn, useLowPerf } from "@/lib/low-perf/store";
import { prefersReducedMotion } from "@/lib/reduced-motion";
import { startMercFiles } from "@/lib/tf-stage-renown/merc-files";

import { ClassShape } from "../squad/class-shape";
import { poseFile } from "../squad/poses";
import { loadMercKit, mercModelUrl } from "./merc-stage-kit";
import {
	retryAfterState,
	type StageRetry,
	StageRetryButton,
} from "./merc-stage-retry";
import {
	releaseContext,
	runMercStage,
	STAGE_REBUILDS,
	type StageState,
} from "./merc-stage-run";
import type { Stage, StageOptions } from "./merc-stage-scene";
import { usePressWord } from "./use-press-word";

/** Builds the scene, its code and three.js downloaded side by side with the
 * first stage. One that went away meanwhile is never built: what the merc
 * wears often changes while they load. */
const createStage = async (
	canvas: HTMLCanvasElement,
	options: StageOptions,
	signal: AbortSignal
): Promise<Stage> => {
	const [scene] = await Promise.all([
		import("./merc-stage-scene"),
		loadMercKit(),
	]);
	signal.throwIfAborted();
	return scene.createStage(canvas, options);
};

/** What the stage says of itself: how to move him only while he is in 3D. */
function stageLabel(
	label: string,
	press: string,
	ready: boolean,
	zoomable: boolean
): string {
	if (!ready) {
		return label;
	}
	const turn = `${label} model. Drag to turn, ${press} to spin`;
	return zoomable
		? `${turn}, scroll or pinch to zoom, double ${press} to reset.`
		: `${turn}.`;
}

export function MercStage({
	bust = false,
	classId,
	className = "lo-stage",
	label,
	fallbackSrc,
	modelUrl,
	silhouette = false,
	loadout,
	hold,
	poseId,
	robot,
	onState,
	onWear,
	zoomable = false,
}: {
	/** Head and shoulders, for a profile picture. */
	bust?: boolean;
	classId: string;
	/** The block class of the stage, for a stage styled elsewhere. */
	className?: string;
	label: string;
	/** The picture that waits for a model with no outline of its own: a
	 * robot's. Without one, the class's outline waits. */
	fallbackSrc?: string;
	/** Another model than the class's merc, such as a robot. */
	modelUrl?: string;
	/** Draw the model as a flat dark shadow. */
	silhouette?: boolean;
	/** The TF2 loadout the merc wears; stock and its idle without one. */
	loadout?: TfClassLoadout | null;
	/** The loadout slot whose weapon the merc holds (primary, secondary,
	 * melee...); the stage picks the primary, or the first weapon held
	 * rather than worn, when not set. */
	hold?: string;
	/** The Catalog pose the merc stands in, given with a loadout: the id in a
	 * public look. His stand pose for the weapon in his hands without one. */
	poseId?: string;
	/** A robot's popfile loadout (robotPreview), built on modelUrl's robot:
	 * the weapon in its hands, what it wears, BLU, in its stand pose. */
	robot?: MvmRobotPreview | null;
	/** Told when he loads, stands and fails. */
	onState?: (state: StageState) => void;
	/** Told which item models went on once the robot is dressed; none when
	 * the 3D stage fails. */
	onWear?: (worn: ReadonlySet<string>) => void;
	/** Zoom and pan like TF2's own preview: the loadout's big stage. */
	zoomable?: boolean;
}) {
	const url = modelUrl ?? mercModelUrl(classId);
	const robotKey = robot ? JSON.stringify(robot) : "";
	const robotLook = useMemo(
		() => (robotKey ? (JSON.parse(robotKey) as MvmRobotPreview) : undefined),
		[robotKey]
	);
	// The latest listeners, read when the stage calls them, so a new function
	// each render does not rebuild the stage.
	const onWearRef = useRef(onWear);
	const onStateRef = useRef(onState);
	useEffect(() => {
		onStateRef.current = onState;
		onWearRef.current = onWear;
	}, [onState, onWear]);
	const canvasRef = useRef<HTMLCanvasElement>(null);
	const stageRef = useRef<Stage | null>(null);
	const press = usePressWord();
	const [state, setState] = useState<StageState>("loading");
	// The stage restarts when what the merc wears changes, not on every new
	// array with the same items in it.
	const outfitKey = loadout && !modelUrl ? JSON.stringify(loadout) : "";
	const dressing = useMemo(
		() =>
			outfitKey
				? {
						classId: classId as TfClassId,
						hold,
						loadout: JSON.parse(outfitKey) as TfClassLoadout,
						poseId,
					}
				: undefined,
		[classId, hold, outfitKey, poseId]
	);

	// A stage whose context the browser took back and gave again is built
	// once more on a new canvas (merc-stage-run.ts): the count of those
	// builds is in the canvas's key, and what is left of them goes to the run.
	const [build, setBuild] = useState(0);
	// The "Load 3D" button, and how many times it was pressed: each press
	// builds the stage again on a new canvas, downloading afresh.
	const [retry, setRetry] = useState<StageRetry>("none");
	const [reload, setReload] = useState(0);
	const lowPerf = useLowPerf().on;

	useEffect(() => {
		const canvas = canvasRef.current;
		if (!canvas) {
			return;
		}
		// Low performance mode: the outline or picture, and no three.js. While
		// hydrating, `lowPerf` is still the server's "off"; the live mode
		// decides.
		if (lowPerf || lowPerfOn()) {
			setState("failed");
			onStateRef.current?.("failed");
			onWearRef.current?.(new Set());
			return;
		}
		const files = new AbortController();
		if (hasWebGL()) {
			const wear = dressing && {
				...dressing,
				poseFile: poseFile(dressing.poseId, dressing.classId),
			};
			startMercFiles(url, wear, files.signal);
		}
		const arrived = mercComing();
		const stop = runMercStage({
			canvas,
			create: (on, options) => createStage(on, options, files.signal),
			hasWebGL,
			onRebuild: () => setBuild((count) => count + 1),
			onRetryable: () => setRetry("offer"),
			onStage: (stage) => {
				stageRef.current = stage;
			},
			onState: (next) => {
				if (next !== "loading") {
					arrived();
				}
				setState(next);
				onStateRef.current?.(next);
				setRetry((now) => retryAfterState(now, next));
				if (next === "ready") {
					watchFrameRate("merc");
				}
			},
			onWear: (worn) => onWearRef.current?.(worn),
			options: {
				bust,
				dressing,
				fitWidth: Boolean(modelUrl),
				modelUrl: url,
				reducedMotion: prefersReducedMotion(),
				robot: robotLook,
				// Only robots and the Tank come in with their own model.
				robotLight: Boolean(modelUrl),
				silhouette,
				zoomable,
			},
			rebuilds: { left: STAGE_REBUILDS - build },
			release: releaseContext,
		});
		return () => {
			arrived();
			stop();
			files.abort();
		};
	}, [
		url,
		silhouette,
		dressing,
		robotLook,
		build,
		reload,
		lowPerf,
		zoomable,
		bust,
	]);

	return (
		<span className={`${className} is-${state}`}>
			{fallbackSrc ? (
				<Image
					alt=""
					className={`${className}__fallback`}
					height={220}
					key={classId}
					src={fallbackSrc}
					unoptimized
					width={220}
				/>
			) : bust ? null : (
				<ClassShape classId={classId as TfClassId} framed />
			)}
			<canvas
				aria-label={stageLabel(label, press, state === "ready", zoomable)}
				className={`${className}__canvas`}
				data-sound="none"
				key={`canvas-${classId}-${url}-${silhouette}-${outfitKey}-${hold ?? ""}-${poseId ?? ""}-${robotKey}-${build}-${reload}`}
				onClick={() => stageRef.current?.spin()}
				ref={canvasRef}
				role="img"
				// Only the 3D merc turns: no grabbing hand over his outline.
				style={state === "ready" ? undefined : { cursor: "default" }}
			/>
			{bust ? null : (
				<StageRetryButton
					label={label}
					onRetry={() => {
						setRetry("trying");
						setReload((count) => count + 1);
					}}
					retry={retry}
				/>
			)}
		</span>
	);
}
