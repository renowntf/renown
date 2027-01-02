// The gestures of a phone, for the whole site from one place. Each of them
// presses a button that is on the screen anyway, so nothing is only for who
// knows the gesture:
// - a finger sideways takes the page with it to the tab beside the open one
//   (tab-pager.ts), or opens the previous or next thing of a drawer
//   (`data-step`, portal/step-keys.tsx);
// - a finger held on a row (`data-hold`) opens its menu, the one of its three
//   dots (`data-hold-menu`);
// - a pull down at the top of a screen loads it again (`data-reload`).
// The height of a drawer is the drawer's own (@renown/ui use-drawer-levels).

import { lastSpeed } from "./slide";
import { pagerAt, type TabPager } from "./tab-pager";
import { atEdge, PULL_READY, pullShown, swipeStep } from "./touch";

/** Where a gesture stays: in the drawer or dialog it starts in, never on to
 * the page under it. */
const WITHIN = '[data-mode="drawer"], [role="dialog"], .rn-app';
/** Text is marked and a slider pulled with a finger of their own. */
const OWN_DRAG = "input, textarea, [contenteditable]";
const RELOAD = "[data-reload]";

const HOLD_MS = 450;
/** A finger that moves this far, in px, is not held still. */
const SLOP = 10;
/** A list can rest this far, in px, from its top and still be at it. */
const TOP = 1;
/** How fast a finger lets go is its speed over this last time. */
const LATELY_MS = 80;
/** The mark turns this long after a pull. */
const BUSY_MS = 900;

/** A slider and a picture that is turned keep their own sideways drag. */
const OWN_ACTION = /none|pan-y/;
const SCROLLS = /auto|scroll/;

const seen = (el: Element) => el.getClientRects().length > 0;

/** What lies between the finger and the edge of its part of the page. */
function under(target: Element, within: Element) {
	let sideways = target.closest(OWN_DRAG) !== null;
	for (
		let box: Element | null = target;
		box && box !== within;
		box = box.parentElement
	) {
		const style = getComputedStyle(box);
		sideways ||=
			OWN_ACTION.test(style.touchAction) ||
			(box.scrollWidth > box.clientWidth && SCROLLS.test(style.overflowX));
	}
	// The page itself scrolls too, so up to the root.
	let atTop = true;
	for (let box: Element | null = target; box; box = box.parentElement) {
		atTop &&= box.scrollTop <= TOP;
	}
	return { atTop, sideways };
}

/** The keys of a drawer that go to its previous and its next thing. */
const keysIn = (within: Element) =>
	[...within.querySelectorAll<HTMLElement>("[data-step]")].filter(seen);

/** The button of the menu a finger held on `target` opens. A link or a button
 * in the row keeps its own press. */
const menuOf = (target: Element) =>
	target.closest("a, button")
		? null
		: target
				.closest("[data-hold]")
				?.querySelector<HTMLElement>("[data-hold-menu]");

interface Finger {
	atTop: boolean;
	holding: ReturnType<typeof setTimeout> | null;
	id: number;
	/** What it has become: "held" took the press, "pull" moves the mark,
	 * "slide" the pages of a row of tabs. */
	is: "held" | "new" | "pull" | "slide" | "swipe";
	/** The pages it takes along, and the way it came. */
	pager: TabPager | null;
	path: { at: number; x: number }[];
	reload: HTMLElement | null;
	sideways: boolean;
	since: number;
	target: Element;
	within: Element;
	x: number;
	y: number;
}

/** Listens until the returned function is called. `mark` is what comes down
 * with a pull (touch-gestures.tsx); `phone` says whether it is one now. */
export function watchTouch(
	mark: HTMLElement,
	phone: () => boolean
): () => void {
	let finger: Finger | null = null;
	let busy: ReturnType<typeof setTimeout> | null = null;

	const show = (px: number, state: string) => {
		mark.style.setProperty("--rn-pull", `${Math.round(px)}px`);
		mark.dataset.state = state;
	};
	const drop = () => {
		if (finger?.holding) {
			clearTimeout(finger.holding);
		}
		if (finger?.is === "pull") {
			show(0, "");
		}
		if (finger?.is === "slide") {
			finger.pager?.drop();
		}
		finger = null;
	};

	const hold = (target: Element) => {
		const menu = menuOf(target);
		if (!menu) {
			return null;
		}
		return setTimeout(() => {
			if (finger) {
				finger.is = "held";
				finger.holding = null;
				navigator.vibrate?.(12);
				menu.click();
			}
		}, HOLD_MS);
	};

	const onStart = (event: TouchEvent) => {
		drop();
		const [touch] = event.touches;
		if (!(phone() && touch) || event.touches.length !== 1) {
			return;
		}
		// Chrome gives a touch beside a button to the button. What counts is
		// what the finger is on: just below a row of tabs, that is the page.
		const target =
			document.elementFromPoint(touch.clientX, touch.clientY) ?? event.target;
		if (!(target instanceof Element)) {
			return;
		}
		const within = target.closest(WITHIN);
		if (!within) {
			return;
		}
		const reload = within.querySelector<HTMLElement>(RELOAD);
		finger = {
			...under(target, within),
			holding: hold(target),
			id: touch.identifier,
			is: "new",
			pager: null,
			path: [],
			reload: reload && seen(reload) && !busy ? reload : null,
			since: event.timeStamp,
			target,
			within,
			x: touch.clientX,
			y: touch.clientY,
		};
	};

	const touchOf = (list: TouchList, at: Finger) =>
		[...list].find((touch) => touch.identifier === at.id);

	/** The pages a finger that goes sideways moves, if any. */
	const pagesOf = (at: Finger, dx: number) =>
		at.sideways ||
		atEdge(at.x, window.innerWidth) ||
		!at.target.isConnected ||
		keysIn(at.within).length > 0
			? null
			: pagerAt(at.target, at.within, dx < 0 ? 1 : -1);

	const begins = (at: Finger, dx: number, dy: number): Finger["is"] => {
		if (Math.max(Math.abs(dx), Math.abs(dy)) < SLOP) {
			return "new";
		}
		if (at.holding) {
			clearTimeout(at.holding);
			at.holding = null;
		}
		if (Math.abs(dx) > Math.abs(dy)) {
			at.pager = pagesOf(at, dx);
			return at.pager?.slides ? "slide" : "swipe";
		}
		return at.reload && at.atTop && dy > 0 ? "pull" : "swipe";
	};

	/** Takes the pages along, from where they were taken. */
	const slide = (at: Finger, x: number, ms: number) => {
		if (at.path.length === 0) {
			at.x = x;
			at.pager?.take();
		}
		at.path.push({ at: ms, x });
		at.pager?.drag(x - at.x);
	};

	const onMove = (event: TouchEvent) => {
		const at = finger;
		const touch = at && touchOf(event.touches, at);
		if (!(at && touch)) {
			return;
		}
		const dy = touch.clientY - at.y;
		if (at.is === "new") {
			at.is = begins(at, touch.clientX - at.x, dy);
			// The browser scrolls already, and would go on below the slide.
			if (at.is === "slide" && !event.cancelable) {
				at.is = "swipe";
				at.pager = null;
			}
		}
		if (at.is === "held" || at.is === "pull" || at.is === "slide") {
			if (event.cancelable) {
				event.preventDefault();
			}
			// Not also a pull on the drawer the row is in.
			event.stopImmediatePropagation();
		}
		if (at.is === "slide") {
			slide(at, touch.clientX, event.timeStamp);
		}
		if (at.is === "pull") {
			const down = pullShown(dy);
			show(down, down >= PULL_READY ? "ready" : "pull");
		}
	};

	const press = (at: Finger, x: number, y: number, ms: number) => {
		if (at.is === "pull") {
			if (pullShown(y - at.y) < PULL_READY) {
				show(0, "");
				return;
			}
			navigator.vibrate?.(8);
			at.reload?.click();
			show(PULL_READY, "busy");
			busy = setTimeout(() => {
				busy = null;
				show(0, "");
			}, BUSY_MS);
			return;
		}
		// Less motion: the swipe is the same, and the tab is just there.
		const step = swipeStep(x - at.x, y - at.y, ms);
		if (
			step !== 0 &&
			!at.sideways &&
			!atEdge(at.x, window.innerWidth) &&
			at.target.isConnected
		) {
			const keys = keysIn(at.within);
			if (keys.length > 0) {
				keys.find((key) => key.dataset.step === String(step))?.click();
			} else if (at.pager && !at.pager.slides) {
				at.pager.go(step);
			}
		}
	};

	const onEnd = (event: TouchEvent) => {
		const at = finger;
		if (!at || touchOf(event.touches, at)) {
			return;
		}
		const touch = touchOf(event.changedTouches, at);
		if (at.holding) {
			clearTimeout(at.holding);
			// On a busy phone the clock comes late: what counts is how long the
			// finger was down.
			if (event.timeStamp - at.since >= HOLD_MS) {
				at.is = "held";
				menuOf(at.target)?.click();
			}
		}
		finger = null;
		if (at.is === "slide") {
			const x = touch?.clientX ?? at.x;
			at.pager?.letGo(x - at.x, lastSpeed(at.path, event.timeStamp, LATELY_MS));
			if (event.cancelable) {
				event.preventDefault();
			}
			return;
		}
		if (at.is === "held") {
			// The menu is open: the same press does not also land on it.
			if (event.cancelable) {
				event.preventDefault();
			}
			return;
		}
		if (touch && at.is !== "new") {
			press(at, touch.clientX, touch.clientY, event.timeStamp - at.since);
		}
	};

	// A long press also asks for the browser's own menu.
	const onMenu = (event: Event) => {
		if (finger?.is === "held" || finger?.holding) {
			event.preventDefault();
		}
	};

	const stop = new AbortController();
	const first = { capture: true, signal: stop.signal };
	window.addEventListener("touchstart", onStart, { ...first, passive: true });
	window.addEventListener("touchmove", onMove, { ...first, passive: false });
	window.addEventListener("touchend", onEnd, { ...first, passive: false });
	window.addEventListener("touchcancel", drop, first);
	window.addEventListener("contextmenu", onMenu, first);
	return () => {
		stop.abort();
		drop();
		if (busy) {
			clearTimeout(busy);
		}
	};
}
