"use client";

// The bought item's icon arcs from the slip into the backpack (or loadout)
// tab, spinning and shrinking on the way; with no tab on screen it lands in
// a small bag the receipt draws in the corner.

import { type RefObject, useEffect } from "react";

import { bump, findTarget } from "./purchase-page";

/** Flies `flyer` from `art` to the target once `flying` turns true. */
export function useIconFlight({
	art,
	bag,
	flight,
	flyer,
	flying,
	onNoTarget,
	target: kind,
}: {
	/** The icon on the slip, where the flight starts. */
	art: RefObject<HTMLImageElement | null>;
	/** The bag drawn when no tab is on screen. */
	bag: RefObject<HTMLSpanElement | null>;
	/** How long the flight takes, in ms. */
	flight: number;
	/** The copy of the icon that flies. */
	flyer: RefObject<HTMLImageElement | null>;
	flying: boolean;
	/** No tab on screen: draw the bag. */
	onNoTarget: () => void;
	target: "backpack" | "loadout";
}): void {
	useEffect(() => {
		if (!flying) {
			return;
		}
		const target = findTarget(kind);
		const source = art.current;
		const icon = flyer.current;
		if (!target) {
			onNoTarget();
		}
		if (!(source && icon)) {
			const timer = window.setTimeout(
				() => bump(target ?? bag.current),
				flight
			);
			return () => window.clearTimeout(timer);
		}
		const from = source.getBoundingClientRect();
		const vw = document.documentElement.clientWidth;
		const to = target
			? target.getBoundingClientRect()
			: { height: 52, left: vw - 68, top: 16, width: 52 };
		const size = Math.max(1, from.width);
		const endScale = Math.max(
			0.3,
			Math.min(1, (Math.min(to.width, to.height) * 0.7) / size)
		);
		const dx = to.left + to.width / 2 - (from.left + size / 2);
		const dy = to.top + to.height / 2 - (from.top + from.height / 2);
		const lift = Math.min(180, 70 + Math.abs(dx) * 0.25);
		const cx = dx * 0.5;
		const cy = Math.min(0, dy) - lift;
		const spin = dx >= 0 ? 24 : -24;
		const frames: Keyframe[] = [];
		const steps = 18;
		for (let i = 0; i <= steps; i += 1) {
			const t = i / steps;
			const x = 2 * (1 - t) * t * cx + t * t * dx;
			const y = 2 * (1 - t) * t * cy + t * t * dy;
			const scale = 1 + (endScale - 1) * t;
			frames.push({
				opacity: i === steps ? 0.4 : 1,
				transform: `translate(${x}px, ${y}px) rotate(${spin * t}deg) scale(${scale})`,
			});
		}
		icon.style.left = `${from.left}px`;
		icon.style.top = `${from.top}px`;
		icon.style.width = `${size}px`;
		icon.style.height = `${from.height}px`;
		icon.classList.add("is-flying");
		const animation = icon.animate(frames, {
			duration: flight,
			easing: "cubic-bezier(0.35, 0.05, 0.6, 1)",
			fill: "forwards",
		});
		animation.onfinish = () => {
			icon.classList.remove("is-flying");
			bump(target ?? bag.current);
		};
		return () => {
			animation.onfinish = null;
		};
	}, [art, bag, flight, flyer, flying, kind, onNoTarget]);
}
