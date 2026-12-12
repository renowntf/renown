"use client";

// A live 3D currency icon: the Australium bar in polished gold, or the Spell
// Shard's green and purple crystal (shard-stage.ts), turning slowly with a
// light sweeping across it. It starts as the still picture of
// the same bar (styles/currency-3d.css) and the live one takes over once its
// first frame is drawn, so the spot is never empty, and stays the still
// where WebGL is missing. Size it with width; the height follows. A click
// spins it round twice and it settles back (shared-renderer.ts).
//
// Use it where a bar leads its panel (a balance, a reward). Small bars in
// lists use the still alone (TfBar in tf-backpack-art.tsx), so a page never
// runs dozens of live icons.

import "../../styles/currency-3d.css";

import { useEffect, useRef } from "react";

import { type CurrencyKind, spinIcon, watchIcon } from "./shared-renderer";

export function Currency3D({
	className,
	kind = "bar",
}: {
	className?: string;
	/** The currency: Australium bars, or Spell Shards. */
	kind?: CurrencyKind;
}) {
	const box = useRef<HTMLSpanElement>(null);
	const canvas = useRef<HTMLCanvasElement>(null);
	useEffect(() => {
		const target = canvas.current;
		if (!target) {
			return;
		}
		return watchIcon(
			target,
			() => {
				box.current?.setAttribute("data-live", "");
			},
			kind
		);
	}, [kind]);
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
