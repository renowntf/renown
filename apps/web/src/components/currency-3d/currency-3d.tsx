"use client";

// A live 3D currency icon: the Australium bar in polished gold, turning
// slowly with a light sweeping across it. The old crystal (shard-stage.ts) is
// kept in code, but nothing draws it since Renown has one currency (#178), and
// it has no still picture any more. It starts as the still picture of
// the same bar (styles/currency-3d.css) and the live one takes over once its
// first frame is drawn, so the spot is never empty, and stays the still
// where WebGL is missing, with reduced motion and in low performance mode
// (lib/low-perf); in the last two three.js is not loaded at all. Size it with
// width; the height follows. A click spins it round twice and it settles back
// (shared-renderer.ts).
//
// Use it where a bar leads its panel (a balance, a reward). Small bars in
// lists use the still alone (TfBar in tf-backpack-art.tsx), so a page never
// runs dozens of live icons.

import "../../styles/currency-3d.css";

import { useEffect, useRef } from "react";

import { watchFrameRate } from "@/lib/low-perf/frame-watch";
import { lowPerfOn, useLowPerf } from "@/lib/low-perf/store";

import { type CurrencyKind, spinIcon, watchIcon } from "./shared-renderer";

export function Currency3D({
	className,
	kind = "bar",
}: {
	className?: string;
	/** The icon: the Australium bar. "shard" is kept code only (#178). */
	kind?: CurrencyKind;
}) {
	const box = useRef<HTMLSpanElement>(null);
	const canvas = useRef<HTMLCanvasElement>(null);
	const lowPerf = useLowPerf().on;
	useEffect(() => {
		const target = canvas.current;
		if (!target) {
			return;
		}
		// Low performance mode: the still picture only. While hydrating,
		// `lowPerf` is still the server's "off"; the live mode decides.
		if (lowPerf || lowPerfOn()) {
			box.current?.removeAttribute("data-live");
			return;
		}
		const stop = watchIcon(
			target,
			(live) => {
				box.current?.toggleAttribute("data-live", live);
				if (live) {
					watchFrameRate("icon");
				}
			},
			kind
		);
		return () => {
			stop();
			box.current?.removeAttribute("data-live");
		};
	}, [kind, lowPerf]);
	// A click spins the bar round: a click on the button or link it sits in
	// (the purse, a price), else on the bar itself. The click still does
	// what it did; the spin only answers it. Where the bar is a still
	// picture the still turns instead (currency-3d.css).
	useEffect(() => {
		const icon = box.current;
		const target = canvas.current;
		if (!(icon && target)) {
			return;
		}
		const host =
			icon.parentElement?.closest<HTMLElement>("button, a, [role=button]") ??
			icon;
		if (host === icon) {
			icon.setAttribute("data-tap", "");
		}
		function spin() {
			if (!(icon && target) || spinIcon(target)) {
				return;
			}
			if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
				return;
			}
			icon.removeAttribute("data-spin");
			// Read the layout so the turn starts again on a second click.
			icon.getBoundingClientRect();
			icon.setAttribute("data-spin", "");
		}
		function settle() {
			icon?.removeAttribute("data-spin");
		}
		host.addEventListener("click", spin);
		icon.addEventListener("animationend", settle);
		return () => {
			host.removeEventListener("click", spin);
			icon.removeEventListener("animationend", settle);
		};
	}, []);
	return (
		<span
			aria-hidden="true"
			className={`c3d${className ? ` ${className}` : ""}`}
			data-kind={kind}
			ref={box}
		>
			<canvas ref={canvas} />
		</span>
	);
}
