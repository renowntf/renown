"use client";

// The hover tilt of Ryu's pass card (packages/ui pass-card-shell.tsx in the
// Ryu repo), ported without the motion library Renown does not ship: the same
// 15 degree tilt at the far edge, 1000px perspective, a 5% lift, a light that
// follows the pointer, and the same spring (stiffness 320, damping 32, mass
// 0.6) settling the tilt in about 0.2s.
//
// Like Ryu's, nothing here re-renders React: every pointer move writes CSS
// variables straight onto the host element, and a spring ticks them per frame.
//   --tilt-x, --tilt-y     the card's rotation, in degrees
//   --glare-x, --glare-y   the pointer over the card, in percent
//   data-tilt="on"         while a mouse or pen is over the card
// The stylesheet decides what to draw with them. A finger has no hover, so
// touch never tilts, and nothing moves under prefers-reduced-motion.

import { useEffect, useRef } from "react";

import { REDUCED_MOTION_QUERY } from "@/lib/reduced-motion";

export const TILT_DEGREES = 15;
export const TILT_PERSPECTIVE_PX = 1000;
export const TILT_HOVER_SCALE = 1.05;
const TILT_SPRING = { damping: 32, mass: 0.6, stiffness: 320 } as const;
/** Small steps keep the spring stable when a frame comes late. */
const MAX_STEP_SECONDS = 1 / 120;
/** Close enough to rest to stop ticking. */
const REST = 0.01;

interface Axis {
	target: number;
	value: number;
	velocity: number;
}

function step(axis: Axis, seconds: number): void {
	const { damping, mass, stiffness } = TILT_SPRING;
	const force =
		-stiffness * (axis.value - axis.target) - damping * axis.velocity;
	axis.velocity += (force / mass) * seconds;
	axis.value += axis.velocity * seconds;
}

function atRest(axis: Axis): boolean {
	return (
		Math.abs(axis.value - axis.target) < REST && Math.abs(axis.velocity) < REST
	);
}

/** Put the returned ref on the element that should tilt on hover. */
export function useTilt<T extends HTMLElement>() {
	const ref = useRef<T>(null);

	useEffect(() => {
		const node = ref.current;
		if (!node) {
			return;
		}
		const reduce = window.matchMedia(REDUCED_MOTION_QUERY);
		const x: Axis = { target: 0, value: 0, velocity: 0 };
		const y: Axis = { target: 0, value: 0, velocity: 0 };
		let frame = 0;
		let last = 0;

		function paint() {
			node?.style.setProperty("--tilt-x", `${x.value.toFixed(3)}deg`);
			node?.style.setProperty("--tilt-y", `${y.value.toFixed(3)}deg`);
		}

		function tick(time: number) {
			let left = Math.min((time - last) / 1000, 0.1);
			last = time;
			while (left > 0) {
				const seconds = Math.min(left, MAX_STEP_SECONDS);
				step(x, seconds);
				step(y, seconds);
				left -= seconds;
			}
			if (atRest(x) && atRest(y)) {
				x.value = x.target;
				y.value = y.target;
				x.velocity = 0;
				y.velocity = 0;
				paint();
				frame = 0;
				return;
			}
			paint();
			frame = requestAnimationFrame(tick);
		}

		function run() {
			if (frame === 0) {
				last = performance.now();
				frame = requestAnimationFrame(tick);
			}
		}

		function move(event: PointerEvent) {
			if (event.pointerType === "touch" || reduce.matches || !node) {
				return;
			}
			const rect = node.getBoundingClientRect();
			// -50 to 50 across the card, 0 in the middle, as in Ryu's card.
			const offsetX = ((event.clientX - rect.left) / rect.width - 0.5) * 100;
			const offsetY = ((event.clientY - rect.top) / rect.height - 0.5) * 100;
			node.dataset.tilt = "on";
			node.style.setProperty("--glare-x", `${offsetX / 2 + 50}%`);
			node.style.setProperty("--glare-y", `${offsetY / 2 + 50}%`);
			x.target = -(offsetY / 50) * TILT_DEGREES;
			y.target = (offsetX / 50) * TILT_DEGREES;
			run();
		}

		function leave() {
			if (!node) {
				return;
			}
			delete node.dataset.tilt;
			node.style.setProperty("--glare-x", "50%");
			node.style.setProperty("--glare-y", "50%");
			x.target = 0;
			y.target = 0;
			run();
		}

		node.addEventListener("pointermove", move);
		node.addEventListener("pointerleave", leave);
		return () => {
			node.removeEventListener("pointermove", move);
			node.removeEventListener("pointerleave", leave);
			cancelAnimationFrame(frame);
		};
	}, []);

	return ref;
}
