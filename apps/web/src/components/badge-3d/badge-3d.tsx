"use client";

// The badge of a level in 3D, for the one place that leads with it (the
// service record). It starts as the picture of the same badge and the live
// model takes over once its first frame is drawn, so the spot is never
// empty. Click it, tap it or press Enter or Space on it and it spins once
// round with a springy settle (badge-stage.ts), with TF2's medal sound; until
// the live model is in, the picture spins instead. It stays a still picture,
// and no button, without motion: with reduced motion and in low performance
// mode (lib/low-perf), where three.js is not loaded at all.

import "../../styles/rank-badge.css";

import { useEffect, useRef, useState } from "react";

import { watchFrameRate } from "@/lib/low-perf/frame-watch";
import { lowPerfOn, useLowPerf } from "@/lib/low-perf/store";
import { prefersReducedMotion } from "@/lib/reduced-motion";

import { badgePicture } from "./badge-picture";
import { type ShownBadge, showBadge } from "./badge-stage";

export function Badge3D({
	className,
	level,
}: {
	className?: string;
	level: number;
}) {
	const box = useRef<HTMLButtonElement>(null);
	const shown = useRef<ShownBadge | null>(null);
	const lowPerf = useLowPerf().on;
	// Decided once mounted: the server cannot know the visitor's motion
	// setting, so it sends the still picture.
	const [moving, setMoving] = useState(false);
	const [spun, setSpun] = useState(0);
	useEffect(() => {
		setMoving(!(lowPerf || prefersReducedMotion()));
	}, [lowPerf]);
	useEffect(() => {
		const host = box.current;
		// While hydrating, `lowPerf` is still the server's "off"; the live
		// mode decides.
		if (!(host && moving) || lowPerfOn()) {
			return;
		}
		const badge = showBadge(host, level, (live) => {
			host.toggleAttribute("data-live", live);
			if (live) {
				watchFrameRate("badge");
			}
		});
		shown.current = badge;
		return () => {
			badge.stop();
			shown.current = null;
			host.removeAttribute("data-live");
		};
	}, [level, moving]);

	const name = className ? `rn-rank ${className}` : "rn-rank";
	const look = badgePicture(level);
	if (!moving) {
		return <span aria-hidden="true" className={name} style={look} />;
	}
	return (
		<button
			aria-label={`Season level ${level} badge. Spin it`}
			className={`${name} rn-rank--spin`}
			data-sound="item-medal"
			// The picture's own spin, while the live badge is not in yet.
			data-spun={spun % 2 === 1 ? "a" : spun > 0 ? "b" : undefined}
			onClick={() => {
				if (!shown.current?.spin()) {
					setSpun((count) => count + 1);
				}
			}}
			ref={box}
			style={look}
			type="button"
		/>
	);
}
