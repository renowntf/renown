"use client";

// A showcase item's 3D model (#263) where it is shown large; where it is small
// it is a still (badge-still.tsx). The large one starts as the still (the
// model's first frame) and the live model takes over once drawn, so the spot
// is never empty; drag it to turn it. It stays the still with reduced motion
// and in low performance mode (lib/low-perf), where three.js is not loaded at
// all. An item with no model file keeps its painted art (`fallback`).

import "../../styles/badge-model.css";

import { type ReactNode, useEffect, useRef, useState } from "react";

import { watchFrameRate } from "@/lib/low-perf/frame-watch";
import { lowPerfOn, useLowPerf } from "@/lib/low-perf/store";
import { prefersReducedMotion } from "@/lib/reduced-motion";

import { showModel } from "./badge-model-live";
import { badgeModelFile, badgeStillFile } from "./badge-models";

/** The live model, for the one place an item is shown large. */
export function BadgeModel3D({
	fallback,
	label,
	name,
}: {
	fallback: ReactNode;
	label: string;
	name: string;
}) {
	const box = useRef<HTMLSpanElement>(null);
	const lowPerf = useLowPerf().on;
	const [moving, setMoving] = useState(false);
	const [broken, setBroken] = useState(false);
	useEffect(() => {
		setMoving(!(lowPerf || prefersReducedMotion()));
	}, [lowPerf]);
	useEffect(() => {
		const host = box.current;
		if (!(host && moving) || broken || lowPerfOn()) {
			return;
		}
		const stop = showModel(host, badgeModelFile(name), (live) => {
			host.toggleAttribute("data-live", live);
			if (live) {
				watchFrameRate("badge");
			}
		});
		return () => {
			stop();
			host.removeAttribute("data-live");
		};
	}, [broken, moving, name]);
	if (broken) {
		return <span className="bm3d bm3d--art">{fallback}</span>;
	}
	return (
		<span
			aria-label={label}
			className="bm3d"
			data-turn={moving ? "" : undefined}
			ref={box}
			role="img"
		>
			{/* biome-ignore lint/performance/noImgElement: the model's own still */}
			{/* biome-ignore lint/a11y/noNoninteractiveElementInteractions: a missing file, not a click */}
			<img
				alt=""
				draggable={false}
				height={256}
				onError={() => setBroken(true)}
				src={badgeStillFile(name)}
				width={256}
			/>
		</span>
	);
}
