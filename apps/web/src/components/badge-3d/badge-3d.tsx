"use client";

// The badge of a level in 3D, for the one place that leads with it (the
// service record). It starts as the picture of the same badge and the live
// model takes over once its first frame is drawn, so the spot is never
// empty. It stays the picture without WebGL, with reduced motion and in low
// performance mode (lib/low-perf), where three.js is not loaded at all.

import "../../styles/rank-badge.css";

import { useEffect, useRef } from "react";

import { watchFrameRate } from "@/lib/low-perf/frame-watch";
import { lowPerfOn, useLowPerf } from "@/lib/low-perf/store";

import { badgePicture } from "./badge-picture";
import { showBadge } from "./badge-stage";

export function Badge3D({
	className,
	level,
}: {
	className?: string;
	level: number;
}) {
	const box = useRef<HTMLSpanElement>(null);
	const lowPerf = useLowPerf().on;
	useEffect(() => {
		const host = box.current;
		// While hydrating, `lowPerf` is still the server's "off"; the live
		// mode decides.
		if (!host || lowPerf || lowPerfOn()) {
			return;
		}
		const stop = showBadge(host, level, () => {
			host.setAttribute("data-live", "");
			watchFrameRate();
		});
		return () => {
			stop();
			host.removeAttribute("data-live");
		};
	}, [level, lowPerf]);
	return (
		<span
			aria-hidden="true"
			className={className ? `rn-rank ${className}` : "rn-rank"}
			ref={box}
			style={badgePicture(level)}
		/>
	);
}
