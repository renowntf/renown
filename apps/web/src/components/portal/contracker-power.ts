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
// - Switching between the daily and weekly orders flashes the static, as the
//   game does when it tunes to another region.
// - Clicking the map where there is no node drops an orange ring at the
//   pointer. Clicks in quick succession make each ring bigger and longer,
//   shrinking back by five steps a second. Valve's comment: "Why? Because
//   it's fun."
//
// With reduced motion none of this moves: the device simply shows, with the
// burst of static still heard once as it does.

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

/** A ref for the device. Darkens it until it is first seen, then runs the
 * power-on once. Returns its own cleanup (React 19 callback refs). */
export function powerOn(device: HTMLElement | null): (() => void) | undefined {
	if (!device) {
		return;
	}
	if (stillDevice()) {
		playSound("map-open");
		return;
	}
	const timers: number[] = [];
	device.dataset.power = "wait";
	device.dataset.glass = "dark";
	const seen = new IntersectionObserver(
		(entries) => {
			if (!entries.some((entry) => entry.isIntersecting)) {
				return;
			}
			seen.disconnect();
			device.dataset.power = "boot";
			playSound("map-open");
			timers.push(
				window.setTimeout(() => playSound("tab"), SWITCH_AT_MS),
				window.setTimeout(() => {
					delete device.dataset.glass;
				}, LIT_AT_MS),
				window.setTimeout(() => {
					device.dataset.power = "on";
				}, BOOT_MS)
			);
		},
		{ threshold: 0.3 }
	);
	seen.observe(device);
	return () => {
		seen.disconnect();
		for (const timer of timers) {
			window.clearTimeout(timer);
		}
		delete device.dataset.power;
		delete device.dataset.glass;
	};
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
	});
}

let clickScale = 1;
let lastClick = 0;

/** A click on the map that hit no node: the game's "nothing here" ring. */
function pingMap(event: MouseEvent, tv: HTMLElement | null) {
	if (
		!tv ||
		(event.target instanceof Element && event.target.closest(".ct-node"))
	) {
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
