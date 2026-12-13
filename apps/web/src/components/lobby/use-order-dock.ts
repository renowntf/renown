"use client";

// The phone order dock's behaviour (order-dock.tsx): open and closed, and
// where the order sheet stands. Closed, the sheet sits in the bar under the
// squad and shows its one green button there; open, it moves into the
// site's bottom drawer (@renown/ui Credenza), and its action (Find a game,
// Join, Cancel) into the drawer's footer, which stays put while the rest
// scrolls. The drawer brings Escape, a tap outside, a swipe down and the
// focus. Wider screens never see the dock: the sheet stays where it is.
//
// The sheet and its action are drawn into two boxes of their own that move
// between those places, so moving them never draws them anew: the queue's
// state and the photograph stay as they were. They are made only in the
// browser, and used only once the page knows it is a phone, so the page as
// first drawn is the same as the server's.

import { useCredenzaPhone } from "@renown/ui/components/credenza";
import { useEffect, useLayoutEffect, useState } from "react";

/** The order sheet inside the dock (portal/order-sheet.tsx, compact). */
export const DOCK_SHEET_ID = "lb-order-sheet";

/** Where the sheet draws its action on a phone, and the place in the sheet
 * that box stands in while the dock is closed. */
export interface DockAction {
	host: HTMLElement;
	slot: (node: HTMLElement | null) => void;
}

/** The places the dock gives the sheet and its action (order-dock.tsx). */
export interface DockSlots {
	bar: (node: HTMLElement | null) => void;
	body: (node: HTMLElement | null) => void;
	footer: (node: HTMLElement | null) => void;
}

export interface OrderDock {
	/** The sheet's action box; null where the sheet is no dock. */
	action: DockAction | null;
	/** Closes the drawer (the mission picker takes its place). */
	close: () => void;
	open: boolean;
	setOpen: (open: boolean) => void;
	/** The sheet's own box; null where the sheet is no dock. */
	sheet: HTMLElement | null;
	slots: DockSlots;
}

function hostBox(): HTMLDivElement {
	const box = document.createElement("div");
	box.className = "lb-hold";
	return box;
}

/** Moves a box into a place, if it is not there already. */
function moveInto(box: HTMLElement, place: HTMLElement | null) {
	if (place && box.parentNode !== place) {
		place.appendChild(box);
	}
}

export function useOrderDock(): OrderDock {
	const phone = useCredenzaPhone();
	const [open, setOpen] = useState(false);
	const [boxes] = useState(() =>
		typeof document === "undefined"
			? null
			: { action: hostBox(), sheet: hostBox() }
	);
	const [bar, setBar] = useState<HTMLElement | null>(null);
	const [body, setBody] = useState<HTMLElement | null>(null);
	const [footer, setFooter] = useState<HTMLElement | null>(null);
	const [goSlot, setGoSlot] = useState<HTMLElement | null>(null);

	// The drawer's body and footer exist while it is on screen, closing
	// motion included; then the sheet goes back to the bar.
	useLayoutEffect(() => {
		if (boxes) {
			moveInto(boxes.sheet, body ?? bar);
			moveInto(boxes.action, footer ?? goSlot);
		}
	}, [bar, body, boxes, footer, goSlot]);

	// A window grown past the phone width has no dock to keep open.
	useEffect(() => {
		if (!phone) {
			setOpen(false);
		}
	}, [phone]);

	const docked = phone && boxes ? boxes : null;
	return {
		action: docked ? { host: docked.action, slot: setGoSlot } : null,
		close: () => setOpen(false),
		open,
		setOpen,
		sheet: docked ? docked.sheet : null,
		slots: { bar: setBar, body: setBody, footer: setFooter },
	};
}
