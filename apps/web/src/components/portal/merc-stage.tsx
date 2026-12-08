"use client";

// The merc on the loadout card, in 3D: the class's own TF2 model playing its
// idle. Given a TF2 loadout, the merc wears it instead (hats, miscs and the
// held weapon, see merc-dress.ts) and stands in TF2's own stand pose for that
// weapon, breathing. Drag to turn it, click to spin it once.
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
	wear,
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
	/** TF2 item models a robot wears over its own, such as the season's
	 * B.M.O.C. (merc-stage-scene.ts). */
	wear?: readonly string[];
	/** Told whether the model ended up wearing every item in `wear`: false
	 * when one failed to load, or when the model itself never showed and the
	 * painted art stands in. */
	onWear?: (worn: boolean) => void;
}) {
	const url = modelUrl ?? mercModelUrl(classId);
	const wearKey = wear?.join("|") ?? "";
	const canvasRef = useRef<HTMLCanvasElement>(null);
	const stageRef = useRef<Stage | null>(null);
	const press = usePressWord();
	const [state, setState] = useState<"loading" | "ready" | "failed">("loading");
	// The newest listener, without restarting the stage when it changes.
	const onWearRef = useRef(onWear);
	useEffect(() => {
		onWearRef.current = onWear;
	}, [onWear]);
	// The stage restarts when what the merc wears changes, not on every new
	// array with the same items in it.
	const outfitKey = loadout && !modelUrl ? JSON.stringify(loadout) : "";
	const dressing = useMemo(
		() =>
			outfitKey
				? {
						classId: classId as TfClassId,
						loadout: JSON.parse(outfitKey) as TfClassLoadout,
					}
				: undefined,
		[classId, outfitKey]
	);

	useEffect(() => {
		const canvas = canvasRef.current;
		if (!canvas) {
			return;
		}
		const fail = () => {
			setState("failed");
			if (wearKey) {
				onWearRef.current?.(false);
			}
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
			// Only robots and the Tank come in with their own model.
			robotLight: Boolean(modelUrl),
			silhouette,
			wear: wearKey ? wearKey.split("|") : undefined,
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
	}, [url, silhouette, dressing, wearKey]);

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
				key={`canvas-${url}-${silhouette}-${outfitKey}-${wearKey}`}
				onClick={() => stageRef.current?.spin()}
				ref={canvasRef}
				role="img"
			/>
		</span>
	);
}
