"use client";

// A showcase item's 3D model (#263) where it is shown large, and its still
// where it is small. The large one starts as the still (the model's first
// frame) and the live model takes over once drawn, so the spot is never
// empty; drag it to turn it. It stays the still with reduced motion and in
// low performance mode (lib/low-perf), where three.js is not loaded at all.
// An item with no model file keeps its painted art (`fallback`).

import "../../styles/badge-model.css";

import { type ReactNode, useEffect, useRef, useState } from "react";

import { watchFrameRate } from "@/lib/low-perf/frame-watch";
import { lowPerfOn, useLowPerf } from "@/lib/low-perf/store";
import { prefersReducedMotion } from "@/lib/reduced-motion";

import { showModel } from "./badge-model-live";
import { badgeModelFile, badgeStillFile } from "./badge-models";

/** The still of a model, for lists and small spots. */
export function BadgeStill({
	className,
	fallback,
	height,
	label,
	name,
	size,
}: {
	/** The painted art's class, so the still sits in the same box. */
	className?: string;
	fallback: ReactNode;
	/** For art that is taller than wide; the still stays centred. */
	height?: number;
	label?: string;
	name: string;
	size: number;
}) {
	const [broken, setBroken] = useState(false);
	if (broken) {
		return fallback;
	}
	return (
		// biome-ignore lint/performance/noImgElement: a small local still
		<img
			alt={label ?? ""}
			className={className ? `bm-still ${className}` : "bm-still"}
			draggable={false}
			height={height ?? size}
			loading="lazy"
			onError={() => setBroken(true)}
			src={badgeStillFile(name)}
			width={size}
		/>
	);
}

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
		const stop = showModel(host, badgeModelFile(name), () => {
			host.setAttribute("data-live", "");
			watchFrameRate();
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
