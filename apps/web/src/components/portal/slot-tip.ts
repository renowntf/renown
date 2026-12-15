"use client";

// The info box of an item slot, as in TF2's backpack: it opens under the slot
// you point at, and above it near the end of the screen. The box is fixed to
// the screen, so it follows its slot while the page scrolls. On a phone a tap
// opens it in the site's bottom drawer instead (info-tip.tsx draws both).

import { useCredenzaPhone } from "@renown/ui/components/credenza";
import { type CSSProperties, useEffect, useRef, useState } from "react";

/** Where the info box of a slot sits on screen. */
export interface SlotTip {
	above: boolean;
	id: string;
	left: number;
	offset: number;
	/** Opened by a tap on a phone: it shows in the bottom drawer, not over
	 * the slot. */
	sheet: boolean;
}

/** How a slot asked for its box: the pointer or the keyboard resting on it,
 * or a tap (a finger, or a click that means "tell me"). */
export type TipHow = "point" | "tap";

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
		sheet: false,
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
	const phone = useCredenzaPhone();
	const [tip, setTip] = useState<SlotTip | null>(null);
	// The drawer stays mounted while it slides away, so `tip` outlives it.
	const [sheetOpen, setSheetOpen] = useState(false);
	const cellRef = useRef<HTMLElement | null>(null);
	// The drawer that just closed hands focus back to its slot, which would
	// open the box over it at once (a key closed it, so the focus shows).
	const shut = useRef<{ at: number; id: string } | null>(null);
	const floating = tip !== null && !tip.sheet;

	function show(id: string, cell: HTMLElement, how: TipHow = "point") {
		if (tip?.sheet) {
			// The drawer has the screen; pointing elsewhere does not swap it.
			return;
		}
		const back = shut.current;
		shut.current = null;
		if (how === "point" && back?.id === id && Date.now() - back.at < 800) {
			return;
		}
		if (how === "tap" && phone) {
			cellRef.current = null;
			setTip({ above: false, id, left: 0, offset: 0, sheet: true });
			setSheetOpen(true);
			return;
		}
		cellRef.current = cell;
		setTip(placeTip(id, cell, room));
	}
	/** Puts the box over a slot away. The drawer closes only by itself: the
	 * slot loses focus and the pointer the moment the drawer opens. */
	function hide() {
		if (tip?.sheet) {
			return;
		}
		cellRef.current = null;
		setTip(null);
	}

	useEffect(() => {
		if (!floating) {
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
	}, [floating, room]);

	return {
		hide,
		/** The drawer's state, for InfoTip (info-tip.tsx). */
		sheet: {
			onClosed: () => {
				if (tip?.sheet) {
					shut.current = { at: Date.now(), id: tip.id };
					setTip(null);
				}
			},
			onOpenChange: setSheetOpen,
			open: sheetOpen,
		},
		show,
		tip,
	};
}

export type SlotTips = ReturnType<typeof useSlotTip>;
