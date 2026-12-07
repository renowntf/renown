"use client";

// The phone order dock's behaviour (order-dock.tsx): open and closed, focus
// into the open sheet and back to the bar, Tab held inside the open sheet,
// Escape, a tap beside it, a swipe down, and closing by itself when the
// window grows past the phone width (where the sheet is no dock).

import {
	type MouseEvent,
	type TouchEvent,
	useCallback,
	useEffect,
	useRef,
	useState,
} from "react";

import {
	DOCK_MEDIA,
	FOCUSABLE,
	swipeCloses,
	swipeStartScroll,
	trappedFocus,
} from "./order-dock-rules";

/** The order sheet inside the dock (portal/order-sheet.tsx, compact). */
export const DOCK_SHEET_ID = "lb-order-sheet";

export interface OrderDock {
	/** The dock (the Orders aside). */
	asideRef: React.RefObject<HTMLElement | null>;
	/** The bar's button: the way in, and the collapse control when open. */
	barRef: React.RefObject<HTMLButtonElement | null>;
	/**
	 * Closes the sheet. Focus goes back to the bar unless something else
	 * takes it (the mission picker, a wider window).
	 */
	close: (returnFocus?: boolean) => void;
	/** A tap on the dimmed lobby beside the open sheet closes it. */
	onBackdropClick: (event: MouseEvent<HTMLElement>) => void;
	onTouchEnd: (event: TouchEvent<HTMLElement>) => void;
	onTouchStart: (event: TouchEvent<HTMLElement>) => void;
	open: boolean;
	toggle: () => void;
}

/** The order sheet inside the dock. */
function sheetIn(aside: HTMLElement | null): HTMLElement | null {
	return aside?.querySelector<HTMLElement>(`#${DOCK_SHEET_ID}`) ?? null;
}

interface TouchStart {
	scrollTop: number;
	x: number;
	y: number;
}

export function useOrderDock(): OrderDock {
	const [open, setOpen] = useState(false);
	const asideRef = useRef<HTMLElement>(null);
	const barRef = useRef<HTMLButtonElement>(null);
	const returnFocus = useRef(true);
	const wasOpen = useRef(false);
	const touch = useRef<TouchStart | null>(null);

	const close = useCallback((back = true) => {
		returnFocus.current = back;
		setOpen(false);
	}, []);

	const toggle = useCallback(() => {
		if (open) {
			close();
		} else {
			setOpen(true);
		}
	}, [open, close]);

	// Focus into the sheet when it opens, back to the bar when it closes.
	useEffect(() => {
		if (open) {
			sheetIn(asideRef.current)?.focus({ preventScroll: true });
		} else if (wasOpen.current && returnFocus.current) {
			barRef.current?.focus({ preventScroll: true });
		}
		wasOpen.current = open;
	}, [open]);

	// While open: Escape closes, Tab stays inside, a wider window closes.
	useEffect(() => {
		if (!open) {
			return;
		}
		const onKey = (event: KeyboardEvent) => {
			if (event.key === "Escape") {
				event.preventDefault();
				close();
				return;
			}
			const aside = asideRef.current;
			if (event.key !== "Tab" || !aside) {
				return;
			}
			const controls = [
				...aside.querySelectorAll<HTMLElement>(FOCUSABLE),
			].filter((element) => element.getClientRects().length > 0);
			const current = controls.indexOf(document.activeElement as HTMLElement);
			const next = trappedFocus(controls.length, current, event.shiftKey);
			if (next !== null) {
				event.preventDefault();
				controls[next]?.focus();
			}
		};
		const phone = window.matchMedia(DOCK_MEDIA);
		const onWidth = () => {
			if (!phone.matches) {
				close(false);
			}
		};
		document.addEventListener("keydown", onKey);
		phone.addEventListener("change", onWidth);
		return () => {
			document.removeEventListener("keydown", onKey);
			phone.removeEventListener("change", onWidth);
		};
	}, [open, close]);

	const onBackdropClick = (event: MouseEvent<HTMLElement>) => {
		if (open && event.target === event.currentTarget) {
			close();
		}
	};

	const onTouchStart = (event: TouchEvent<HTMLElement>) => {
		const finger = event.touches.item(0);
		const sheet = sheetIn(asideRef.current);
		touch.current =
			open && finger && event.touches.length === 1
				? {
						scrollTop: swipeStartScroll(
							sheet?.scrollTop ?? 0,
							Boolean(sheet?.contains(event.target as Node))
						),
						x: finger.clientX,
						y: finger.clientY,
					}
				: null;
	};

	const onTouchEnd = (event: TouchEvent<HTMLElement>) => {
		const start = touch.current;
		const finger = event.changedTouches.item(0);
		touch.current = null;
		if (!(start && finger && open)) {
			return;
		}
		const swipe = {
			dx: finger.clientX - start.x,
			dy: finger.clientY - start.y,
			startScrollTop: start.scrollTop,
		};
		if (swipeCloses(swipe)) {
			close();
		}
	};

	return {
		asideRef,
		barRef,
		close,
		onBackdropClick,
		onTouchEnd,
		onTouchStart,
		open,
		toggle,
	};
}
