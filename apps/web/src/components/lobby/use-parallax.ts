"use client";

// The lobby looks back at the mouse: the background slides a little one way
// and the deck a little the other, as a game's menu scene does when its
// camera follows the pointer. The hook only writes two numbers from -1 to 1
// (--lb-px, --lb-py) on the lobby; lobby.css does the moving. Nothing moves
// on a touch screen or with reduced motion.

import { type RefObject, useEffect } from "react";

import { prefersReducedMotion } from "@/lib/reduced-motion";

/** How much of the way to the pointer the view closes each frame. */
const EASE = 0.08;

export function useParallax(ref: RefObject<HTMLElement | null>) {
	useEffect(() => {
		const node = ref.current;
		if (
			!(
				node && window.matchMedia("(hover: hover) and (pointer: fine)").matches
			) ||
			prefersReducedMotion()
		) {
			return;
		}
		let frame = 0;
		const aim = { x: 0, y: 0 };
		const now = { x: 0, y: 0 };
		function step() {
			now.x += (aim.x - now.x) * EASE;
			now.y += (aim.y - now.y) * EASE;
			node?.style.setProperty("--lb-px", now.x.toFixed(3));
			node?.style.setProperty("--lb-py", now.y.toFixed(3));
			const settled =
				Math.abs(aim.x - now.x) < 0.002 && Math.abs(aim.y - now.y) < 0.002;
			frame = settled ? 0 : requestAnimationFrame(step);
		}
		function onMove(event: PointerEvent) {
			const box = node?.getBoundingClientRect();
			if (!box?.width) {
				return;
			}
			aim.x = Math.max(
				-1,
				Math.min(1, ((event.clientX - box.left) / box.width) * 2 - 1)
			);
			aim.y = Math.max(
				-1,
				Math.min(1, ((event.clientY - box.top) / box.height) * 2 - 1)
			);
			if (!frame) {
				frame = requestAnimationFrame(step);
			}
		}
		window.addEventListener("pointermove", onMove, { passive: true });
		return () => {
			window.removeEventListener("pointermove", onMove);
			cancelAnimationFrame(frame);
		};
	}, [ref]);
}
