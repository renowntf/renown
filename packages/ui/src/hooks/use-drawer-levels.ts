"use client";

// The bottom drawer's two heights (drawer-frame.tsx). It opens at about half
// the screen. Pulled up, by its handle or by its content, it is nearly as
// tall as the screen and its content scrolls; pulled down from the top of
// that content it is back at half, and the next pull down closes it (Base
// UI's own swipe). A drawer whose content fits in the half has one height.
//
// The height is one custom property, --rn-sheet-max (the app's stylesheet
// has the two values, by data-level on the drawer). A finger writes that
// property on the drawer itself, so whatever is laid out from it follows, and
// nothing ever stands below the screen's edge: a footer is in sight at both.

import {
	type DrawerLevel,
	drawerDrag,
	drawerLevelAfter,
} from "@renown/ui/lib/drawer-levels";
import { useEffect, useRef, useState } from "react";

const MAX = "--rn-sheet-max";
/** What the phone's keyboard covers, and the height it leaves. */
const KEYBOARD = "--rn-keyboard";
const ROOM = "--rn-room";

const SETTLE_MS = 380;
const EASE = "cubic-bezier(0.32, 0.72, 0, 1)";
const STILL = "(prefers-reduced-motion: reduce)";

/** Fields that bring up the keyboard. */
const TYPED =
	'textarea, [contenteditable="true"], input:not([type="button"], [type="checkbox"], [type="color"], [type="file"], [type="image"], [type="radio"], [type="range"], [type="reset"], [type="submit"])';
/** What keeps its own touch: a slider, and what says so itself. */
const OWN_TOUCH =
	'input[type="range"], [data-base-ui-swipe-ignore]:not([data-base-ui-swipe-ignore="x"])';
/** So does a map that a finger drags every way. */
const OWN_ACTION = /none|pan-x/;
const SCROLLS = /auto|scroll/;
/** Before this a finger on a row that scrolls sideways has no direction. */
const SLOP = 6;
/** A list can rest this far, in px, from its top and still be at it. */
const TOP = 1;
/** The speed of a swipe is that of its last moments, in ms. */
const LATELY = 80;

const px = (value: number) => `${Math.round(value)}px`;

/** The tallest the drawer may be at a level, in px. */
function capAt(popup: HTMLElement, level: DrawerLevel): number {
	const was = popup.dataset.level;
	const held = popup.style.getPropertyValue(MAX);
	popup.style.removeProperty(MAX);
	popup.dataset.level = level;
	const cap = Number.parseFloat(getComputedStyle(popup).maxHeight);
	popup.dataset.level = was;
	if (held) {
		popup.style.setProperty(MAX, held);
	}
	return cap;
}

/** The boxes between the finger and the drawer that scroll up and down,
 * whether one of them scrolls sideways, and whether one takes every drag. */
function scrollersAt(target: Element, popup: HTMLElement) {
	const upright: Element[] = [];
	let sideways = false;
	let own = false;
	for (
		let box: Element | null = target;
		box && box !== popup;
		box = box.parentElement
	) {
		const style = getComputedStyle(box);
		own ||= OWN_ACTION.test(style.touchAction);
		if (box.scrollHeight > box.clientHeight && SCROLLS.test(style.overflowY)) {
			upright.push(box);
		}
		if (box.scrollWidth > box.clientWidth && SCROLLS.test(style.overflowX)) {
			sideways = true;
		}
	}
	return { own, sideways, upright };
}

interface Touched {
	/** The drawer's height when the finger took hold of it; null before. */
	height: number | null;
	/** The least and the most it can be pulled to. */
	least: number;
	most: number;
	id: number;
	path: { at: number; y: number }[];
	sideways: boolean;
	upright: Element[];
	x: number;
	y: number;
}

/** Runs one drawer's heights until the returned function is called. */
function watchLevels(
	popup: HTMLElement,
	onLevel: (level: DrawerLevel) => void,
	onTall: (tall: boolean) => void
) {
	let touched: Touched | null = null;
	let moving: Animation | null = null;
	let pressed = false;
	const levelNow = (): DrawerLevel =>
		popup.dataset.level === "full" ? "full" : "half";
	/** It fills the half, so there may be more to see. */
	const isTall = () =>
		popup.offsetHeight >=
		Math.min(capAt(popup, "half"), capAt(popup, "full")) - 1;

	const measure = () => {
		if (!(moving || touched?.height)) {
			onTall(isTall());
		}
	};

	const settle = (level: DrawerLevel) => {
		const from = popup.offsetHeight;
		moving?.cancel();
		moving = null;
		popup.style.removeProperty(MAX);
		// On the element at once, to measure; React writes the same value.
		popup.dataset.level = level;
		onLevel(level);
		const to = popup.offsetHeight;
		if (from === to || matchMedia(STILL).matches) {
			measure();
			return;
		}
		const run = popup.animate(
			[
				{ height: px(from), maxHeight: px(from) },
				{ height: px(to), maxHeight: px(to) },
			],
			{ duration: SETTLE_MS, easing: EASE }
		);
		moving = run;
		run.onfinish = () => {
			if (moving === run) {
				moving = null;
				measure();
			}
		};
	};

	const onStart = (event: TouchEvent) => {
		const [finger] = event.touches;
		if (touched?.height) {
			// A second finger: let go where it is.
			settle(levelNow());
		}
		touched = null;
		const { target } = event;
		if (
			event.touches.length !== 1 ||
			!finger ||
			!(target instanceof Element && popup.contains(target)) ||
			target.closest(OWN_TOUCH) ||
			!isTall()
		) {
			return;
		}
		const { own, ...scrollers } = scrollersAt(target, popup);
		if (own) {
			return;
		}
		touched = {
			...scrollers,
			height: null,
			id: finger.identifier,
			least: capAt(popup, "half"),
			most: capAt(popup, "full"),
			path: [],
			x: finger.clientX,
			y: finger.clientY,
		};
	};

	/** Whether this finger moves the drawer, asked once, as it sets off. */
	const takes = (event: TouchEvent, at: Touched, x: number, y: number) => {
		const dx = x - at.x;
		const dy = y - at.y;
		if (at.sideways && Math.max(Math.abs(dx), Math.abs(dy)) < SLOP) {
			return "wait";
		}
		if (!(event.cancelable && getSelection()?.isCollapsed !== false)) {
			return "leave";
		}
		return drawerDrag({
			dx,
			dy,
			level: levelNow(),
			scrolled: at.upright.some((box) => box.scrollTop > TOP),
		});
	};

	// On the window, before Base UI's own listener on the document: a finger
	// that changes the height is not also a swipe that closes the drawer.
	const onMove = (event: TouchEvent) => {
		const at = touched;
		const finger = [...event.touches].find((one) => one.identifier === at?.id);
		if (!(at && finger)) {
			return;
		}
		const { clientX: x, clientY: y } = finger;
		if (at.height === null) {
			const drag = takes(event, at, x, y);
			if (drag === "leave") {
				touched = null;
			}
			if (drag === "leave" || drag === "wait") {
				return;
			}
			at.height = popup.offsetHeight;
			at.y = y;
			moving?.cancel();
			moving = null;
		}
		event.preventDefault();
		event.stopPropagation();
		at.path.push({ at: event.timeStamp, y });
		const height = Math.min(at.most, Math.max(at.least, at.height + at.y - y));
		popup.style.setProperty(MAX, px(height));
		// All of the content is in sight: the finger pulls no further, and has
		// the edge in hand again as soon as it turns back.
		const spare = height - popup.offsetHeight;
		if (spare > 1) {
			at.height -= spare;
		}
	};

	const onEnd = (event: TouchEvent) => {
		const at = touched;
		if (!at || [...event.touches].some((one) => one.identifier === at.id)) {
			return;
		}
		touched = null;
		if (at.height === null) {
			return;
		}
		const last = at.path.at(-1) ?? { at: event.timeStamp, y: at.y };
		const before = at.path.find((one) => event.timeStamp - one.at <= LATELY);
		const speed =
			before && last.at > before.at
				? (last.y - before.y) / (last.at - before.at)
				: 0;
		const level = levelNow();
		const next =
			event.type === "touchcancel"
				? level
				: drawerLevelAfter(level, last.y - at.y, speed);
		if (next !== level) {
			navigator.vibrate?.(8);
		}
		settle(next);
	};

	/** The field in the drawer that is being typed in. */
	const typedIn = () => {
		const field = document.activeElement;
		return field instanceof HTMLElement &&
			popup.contains(field) &&
			field.matches(TYPED)
			? field
			: null;
	};
	const grow = () => {
		if (levelNow() === "half") {
			settle("full");
		}
	};
	// A phone's keyboard covers the foot of the screen without making the
	// page any shorter. The drawer stands on it and keeps to the room that is
	// left, so neither the field nor the footer is under it.
	const view = window.visualViewport;
	const fit = () => {
		const field = typedIn();
		const covered = view
			? window.innerHeight - view.height - view.offsetTop
			: 0;
		if (!(field && view && covered > 0)) {
			popup.style.removeProperty(KEYBOARD);
			popup.style.removeProperty(ROOM);
			return;
		}
		const room = px(view.height);
		const moved =
			popup.style.getPropertyValue(KEYBOARD) !== px(covered) ||
			popup.style.getPropertyValue(ROOM) !== room;
		popup.style.setProperty(KEYBOARD, px(covered));
		popup.style.setProperty(ROOM, room);
		grow();
		if (moved) {
			field.scrollIntoView({ block: "nearest" });
		}
	};

	// A field that has the keys from the start leaves the drawer at half
	// until it is used.
	const onPress = () => {
		pressed = true;
	};
	const onFocus = () => {
		if (pressed && typedIn()) {
			grow();
		}
		fit();
	};
	// A tap on the field that has the keys already brings the keyboard too.
	const onTap = (event: Event) => {
		if (typedIn() === event.target) {
			grow();
		}
	};
	const onInput = () => {
		if (typedIn()) {
			grow();
		}
	};

	const watch = new ResizeObserver(measure);
	watch.observe(popup);
	const stop = new AbortController();
	const { signal } = stop;
	const first = { capture: true, signal };
	window.addEventListener("touchstart", onStart, { ...first, passive: true });
	window.addEventListener("touchmove", onMove, { ...first, passive: false });
	window.addEventListener("touchend", onEnd, first);
	window.addEventListener("touchcancel", onEnd, first);
	popup.addEventListener("pointerdown", onPress, { signal });
	popup.addEventListener("click", onTap, { signal });
	popup.addEventListener("focusin", onFocus, { signal });
	popup.addEventListener("focusout", fit, { signal });
	popup.addEventListener("input", onInput, { signal });
	view?.addEventListener("resize", fit, { signal });
	view?.addEventListener("scroll", fit, { signal });
	return {
		stop: () => {
			stop.abort();
			watch.disconnect();
			moving?.cancel();
		},
		toggle: () => settle(levelNow() === "full" ? "half" : "full"),
	};
}

/** A drawer's height: where it is, whether it has a second one, and the two
 * parts to put on it, `ref` on the drawer and `toggle` on its handle. */
export function useDrawerLevels() {
	const [popup, ref] = useState<HTMLElement | null>(null);
	const [level, setLevel] = useState<DrawerLevel>("half");
	const [tall, setTall] = useState(false);
	const run = useRef<ReturnType<typeof watchLevels> | null>(null);
	useEffect(() => {
		if (!popup) {
			return;
		}
		const levels = watchLevels(popup, setLevel, setTall);
		run.current = levels;
		return () => {
			run.current = null;
			levels.stop();
		};
	}, [popup]);
	return { level, ref, tall, toggle: () => run.current?.toggle() };
}
