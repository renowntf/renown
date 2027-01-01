"use client";

// How the ConTracker behaves, after the game's own code for its map
// (tf_quest_map_panel.cpp, tf_quest_map_region_panel.cpp and the
// QuestMap_Start animation in hudanimations_tf.txt):
//
// - It powers on the first time it comes into view: a black screen and the
//   burst of static the game plays as the device opens (CYOA.MapOpen), a line
//   of static that stretches across and then opens up to fill the glass, the
//   power switch clicking at 0.4s, the black gone at 0.6s, and the static
//   settling to a faint hiss over the map. The timeline lives in
//   styles/rotation/contracker-power.css; this file only moves the device from
//   "wait" (dark, not seen yet) to "boot" to "on".
// - The Power switch on the bezel turns it off and on again, as the game's
//   PowerSwitchButton does: off, the picture folds to a line and a dot and
//   the glass goes black; on, it runs the same power-on as the first time,
//   without the second click (the switch itself made it). Off, it makes the
//   game's power-down sound (CYOA.MapClose), as it does when the merc leaves
//   the Contracts tab with the screen on.
// - While the screen is on, the device plays its own radio (the game's
//   CYOA.MenuMusic) in place of the menu music; off, the menu music comes
//   back (music.ts).
// - Opening a folder or going back flashes the static, as the game does when
//   it tunes to another region.
// - Clicking the map where there is no node drops an orange ring at the
//   pointer. Clicks in quick succession make each ring bigger and longer,
//   shrinking back by five steps a second. Valve's comment: "Why? Because
//   it's fun."
//
// With reduced motion none of this moves: the device simply shows, with the
// burst of static still heard once as it does.

import { setMusicPlace } from "../music";
import { playSound } from "../sound";

/** When the switch clicks, when the glass has light (the picked node's sheet
 * prints on it from then), and when the boot is over. */
const SWITCH_AT_MS = 400;
const LIT_AT_MS = 700;
const BOOT_MS = 1800;

function stillDevice(): boolean {
	return (
		typeof window.matchMedia !== "function" ||
		window.matchMedia("(prefers-reduced-motion: reduce)").matches ||
		typeof IntersectionObserver === "undefined"
	);
}

/** The devices with their screen on: while there is one, the music is the
 * ConTracker's radio. */
const lit = new Set<HTMLElement>();

function setLit(device: HTMLElement, on: boolean) {
	if (on) {
		lit.add(device);
	} else {
		lit.delete(device);
	}
	setMusicPlace(lit.size > 0 ? "contracker" : "menu");
}

/** The screen goes dark: the power-down sound, if it was on. */
function powerDown(device: HTMLElement) {
	if (lit.has(device)) {
		playSound("map-close");
	}
	setLit(device, false);
}

/** The power-on still to come for each device, so the switch can cut it. */
const pending = new WeakMap<HTMLElement, number[]>();

function cancelBoot(device: HTMLElement) {
	for (const timer of pending.get(device) ?? []) {
		window.clearTimeout(timer);
	}
	pending.delete(device);
}

/** The power-on: static burst, the switch's click when the device turned
 * itself on (`click`), light on the glass, then the faint hiss. */
function boot(device: HTMLElement, click: boolean) {
	cancelBoot(device);
	device.dataset.power = "boot";
	device.dataset.glass = "dark";
	playSound("map-open");
	const timers = [
		window.setTimeout(() => {
			delete device.dataset.glass;
			setLit(device, true);
		}, LIT_AT_MS),
		window.setTimeout(() => {
			device.dataset.power = "on";
		}, BOOT_MS),
	];
	if (click) {
		timers.push(window.setTimeout(() => playSound("tab"), SWITCH_AT_MS));
	}
	pending.set(device, timers);
}

/** A ref for the device. Darkens it until it is first seen, then runs the
 * power-on once. Returns its own cleanup (React 19 callback refs). */
export function powerOn(device: HTMLElement | null): (() => void) | undefined {
	if (!device) {
		return;
	}
	if (stillDevice()) {
		playSound("map-open");
		setLit(device, true);
		return () => powerDown(device);
	}
	device.dataset.power = "wait";
	device.dataset.glass = "dark";
	const seen = new IntersectionObserver(
		(entries) => {
			if (!entries.some((entry) => entry.isIntersecting)) {
				return;
			}
			seen.disconnect();
			// Switched off before it was ever seen: it stays off.
			if (device.dataset.power === "wait") {
				boot(device, true);
			}
		},
		{ threshold: 0.3 }
	);
	seen.observe(device);
	return () => {
		seen.disconnect();
		cancelBoot(device);
		powerDown(device);
		delete device.dataset.power;
		delete device.dataset.glass;
	};
}

/** The Power switch: off folds the picture away to a black glass, on powers
 * the device up again. Takes the switch; works on the device around it. */
export function switchPower(control: HTMLElement, on: boolean) {
	const device = control.closest<HTMLElement>(".ct-dev");
	if (!device) {
		return;
	}
	cancelBoot(device);
	if (!on) {
		device.dataset.power = "down";
		delete device.dataset.glass;
		powerDown(device);
		return;
	}
	if (stillDevice()) {
		delete device.dataset.power;
		playSound("map-open");
		setLit(device, true);
		return;
	}
	boot(device, false);
}

/** The static flares and dies down, as when the game tunes to a region. */
export function flashStatic(tv: HTMLElement | null) {
	const hiss = tv?.querySelector<HTMLElement>(".ct-tv__static");
	if (!hiss || stillDevice() || typeof hiss.animate !== "function") {
		return;
	}
	hiss.animate([{ opacity: 1 }, { opacity: 0.08 }], {
		duration: 400,
		easing: "ease-out",
		// The box that fades and slides (rotation/contracker-power.css).
		pseudoElement: "::before",
	});
}

let clickScale = 1;
let lastClick = 0;

/** What on the screen takes a click of its own. */
const KEYS = ".ct-node, .ct-folder, .ct-head__back";

/** A click on the map that hit no node: the game's "nothing here" ring. */
function pingMap(event: MouseEvent, tv: HTMLElement | null) {
	if (!tv || (event.target instanceof Element && event.target.closest(KEYS))) {
		return;
	}
	playSound("node-absent");
	const now = performance.now();
	clickScale = Math.max(1, clickScale - ((now - lastClick) / 1000) * 5);
	lastClick = now;
	const scale = clickScale;
	clickScale = Math.min(24, clickScale + 1);
	if (stillDevice() || typeof tv.animate !== "function") {
		return;
	}
	const box = tv.getBoundingClientRect();
	const ring = document.createElement("i");
	ring.className = "ct-tv__ping";
	ring.style.left = `${event.clientX - box.left}px`;
	ring.style.top = `${event.clientY - box.top}px`;
	tv.append(ring);
	const radius = 30 * scale;
	ring
		.animate(
			[
				{ height: "10px", opacity: 1, width: "10px" },
				{ height: `${radius * 2}px`, opacity: 0, width: `${radius * 2}px` },
			],
			{ duration: 300 * scale, easing: "linear" }
		)
		.finished.catch(() => undefined)
		.finally(() => ring.remove());
}

/** A ref for the screen: rings on the empty map. The nodes are the buttons;
 * the ring is only a flourish, so it needs no key of its own. */
export function listenForPings(
	screen: HTMLElement | null
): (() => void) | undefined {
	if (!screen) {
		return;
	}
	const onClick = (event: MouseEvent) =>
		pingMap(event, screen.querySelector<HTMLElement>(".ct-tv"));
	screen.addEventListener("click", onClick);
	return () => screen.removeEventListener("click", onClick);
}
