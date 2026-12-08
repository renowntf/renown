"use client";

// The merc on the loadout card, in 3D: the class's own TF2 model playing its
// idle. Given a TF2 loadout, the merc wears it instead (hats, miscs and the
// held weapon, dressed by titan.tf's stage, lib/tf-stage) and stands in TF2's
// own stand pose for that weapon, breathing. Drag to turn it, click to spin
// it once.
// three.js loads only here, after the card is on screen. Until the model is
// ready, or when the device has no WebGL, the painted class art shows.
// The scene itself is merc-stage-scene.ts.

import type { TfClassId, TfClassLoadout } from "@renown/game-data";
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
}) {
	const url = modelUrl ?? mercModelUrl(classId);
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
		if (!hasWebGL()) {
			setState("failed");
			return;
		}
		setState("loading");
		let cancelled = false;
		createStage(canvas, {
			dressing,
			fitWidth: Boolean(modelUrl),
			modelUrl: url,
			onFail: () => !cancelled && setState("failed"),
			onReady: () => !cancelled && setState("ready"),
			reducedMotion: prefersReducedMotion(),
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
			.catch(() => !cancelled && setState("failed"));
		return () => {
			cancelled = true;
			stageRef.current?.dispose();
			stageRef.current = null;
		};
	}, [url, silhouette, dressing]);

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
				key={`canvas-${url}-${silhouette}-${outfitKey}-${hold ?? ""}`}
				onClick={() => stageRef.current?.spin()}
				ref={canvasRef}
				role="img"
			/>
		</span>
	);
}
