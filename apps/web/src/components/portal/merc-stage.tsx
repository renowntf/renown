"use client";

// The merc on the loadout card, in 3D: the class's own TF2 model playing its
// idle. Given a TF2 loadout, the merc wears it instead (hats, miscs and the
// held weapon, dressed by titan.tf's stage, lib/tf-stage) and stands in TF2's
// own stand pose for that weapon, breathing. A robot comes with its own
// model and its popfile loadout, and is built the same way in BLU
// (lib/tf-stage-renown/robot). Drag to turn it, click to spin it once.
// three.js loads only here, after the card is on screen. Until the model is
// ready, or when the device has no WebGL, the painted class art shows.
// The scene itself is merc-stage-scene.ts.

import type {
	MvmRobotPreview,
	TfClassId,
	TfClassLoadout,
} from "@renown/game-data";
import Image from "next/image";
import { useEffect, useMemo, useRef, useState } from "react";

import { prefersReducedMotion } from "@/lib/reduced-motion";

import { hasWebGL, mercModelUrl } from "./merc-stage-kit";
import { createStage, type Stage } from "./merc-stage-scene";
import { usePressWord } from "./use-press-word";

// Other stages (the squad lineup, the podium) take these from here.
export { hasWebGL, loadMercKit, mercModelUrl } from "./merc-stage-kit";

export function MercStage({
	classId,
	className = "lo-stage",
	label,
	fallbackSrc,
	modelUrl,
	silhouette = false,
	loadout,
	hold,
	robot,
	onWear,
}: {
	classId: string;
	/** The block class of the stage, for a stage styled elsewhere. */
	className?: string;
	label: string;
	fallbackSrc: string;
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
	/** A robot's popfile loadout (robotPreview), built on modelUrl's robot:
	 * the weapon in its hands, what it wears, BLU, in its stand pose. */
	robot?: MvmRobotPreview | null;
	/** Told which item models went on once the robot is dressed; none when
	 * the 3D stage fails and the painted art stands in. */
	onWear?: (worn: ReadonlySet<string>) => void;
}) {
	const url = modelUrl ?? mercModelUrl(classId);
	const robotKey = robot ? JSON.stringify(robot) : "";
	const robotLook = useMemo(
		() => (robotKey ? (JSON.parse(robotKey) as MvmRobotPreview) : undefined),
		[robotKey]
	);
	// The latest listener, read when the robot is dressed, so a new function
	// each render does not rebuild the stage.
	const onWearRef = useRef(onWear);
	useEffect(() => {
		onWearRef.current = onWear;
	}, [onWear]);
	const canvasRef = useRef<HTMLCanvasElement>(null);
	const stageRef = useRef<Stage | null>(null);
	const press = usePressWord();
	const [state, setState] = useState<"loading" | "ready" | "failed">("loading");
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
					}
				: undefined,
		[classId, hold, outfitKey]
	);

	useEffect(() => {
		const canvas = canvasRef.current;
		if (!canvas) {
			return;
		}
		// The painted art stands in: nothing went on.
		const fail = () => {
			setState("failed");
			onWearRef.current?.(new Set());
		};
		if (!hasWebGL()) {
			fail();
			return;
		}
		setState("loading");
		let cancelled = false;
		createStage(canvas, {
			dressing,
			fitWidth: Boolean(modelUrl),
			modelUrl: url,
			onFail: () => !cancelled && fail(),
			onReady: () => !cancelled && setState("ready"),
			onWear: (worn) => !cancelled && onWearRef.current?.(worn),
			reducedMotion: prefersReducedMotion(),
			robot: robotLook,
			// Only robots and the Tank come in with their own model.
			robotLight: Boolean(modelUrl),
			silhouette,
		})
			.then((stage) => {
				if (cancelled) {
					stage.dispose();
				} else {
					stageRef.current = stage;
				}
			})
			.catch(() => !cancelled && fail());
		return () => {
			cancelled = true;
			stageRef.current?.dispose();
			stageRef.current = null;
		};
	}, [url, silhouette, dressing, robotLook]);

	return (
		<span className={`${className} is-${state}`}>
			<Image
				alt=""
				className={`${className}__fallback`}
				height={220}
				key={classId}
				src={fallbackSrc}
				unoptimized
				width={220}
			/>
			<canvas
				aria-label={`${label} model. Drag to turn, ${press} to spin.`}
				className={`${className}__canvas`}
				data-sound="none"
				key={`canvas-${url}-${silhouette}-${outfitKey}-${hold ?? ""}-${robotKey}`}
				onClick={() => stageRef.current?.spin()}
				ref={canvasRef}
				role="img"
			/>
		</span>
	);
}
