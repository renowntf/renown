"use client";

// The info box of an item slot, as in TF2's backpack: it opens under the slot
// you point at, and above it near the end of the screen. The box is fixed to
// the screen, so it follows its slot while the page scrolls.

import { type CSSProperties, useEffect, useRef, useState } from "react";

/** Where the info box of a slot sits on screen. */
export interface SlotTip {
	above: boolean;
	id: string;
	left: number;
	offset: number;
}

// Half the box width plus a margin.
const TIP_HALF = 142;

function placeTip(id: string, cell: HTMLElement, room: number): SlotTip {
	const rect = cell.getBoundingClientRect();
	const width = document.documentElement.clientWidth;
	const height = window.innerHeight;
	const left = Math.min(
		Math.max(rect.left + rect.width / 2, TIP_HALF),
		Math.max(TIP_HALF, width - TIP_HALF)
	);
	const above = rect.bottom + room > height && rect.top > room;
	return {
		above,
		id,
		left,
		offset: above ? height - rect.top + 30 : rect.bottom + 10,
	};
}

/** The inline position of the box. */
export function tipStyle(tip: SlotTip): CSSProperties {
	return tip.above
		? { bottom: tip.offset, left: tip.left }
		: { left: tip.left, top: tip.offset };
}

/**
 * One info box for a grid of slots. `room` is the height the box needs under
 * a slot before it opens above it instead.
 */
export function useSlotTip(room = 190) {
	const [tip, setTip] = useState<SlotTip | null>(null);
	const cellRef = useRef<HTMLElement | null>(null);
	const open = tip !== null;

	function show(id: string, cell: HTMLElement) {
		cellRef.current = cell;
		setTip(placeTip(id, cell, room));
	}
	function hide() {
		cellRef.current = null;
		setTip(null);
	}

	useEffect(() => {
		if (!open) {
			return;
		}
		function follow() {
			const cell = cellRef.current;
			setTip((current) =>
				current && cell?.isConnected ? placeTip(current.id, cell, room) : null
			);
		}
		function onKey(event: KeyboardEvent) {
			if (event.key === "Escape") {
				setTip(null);
			}
		}
		// A finger has no hover to leave with: a tap anywhere else puts the
		// box away.
		function onDown(event: PointerEvent) {
			const cell = cellRef.current;
			if (
				cell &&
				event.target instanceof Node &&
				!cell.contains(event.target)
			) {
				setTip(null);
			}
		}
		window.addEventListener("scroll", follow, { capture: true, passive: true });
		window.addEventListener("resize", follow);
		window.addEventListener("keydown", onKey);
		window.addEventListener("pointerdown", onDown);
		return () => {
			window.removeEventListener("scroll", follow, { capture: true });
			window.removeEventListener("resize", follow);
			window.removeEventListener("keydown", onKey);
			window.removeEventListener("pointerdown", onDown);
		};
	}, [open, room]);

	return { hide, show, tip };
}
