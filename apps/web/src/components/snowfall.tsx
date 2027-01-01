"use client";

// The snow over the site in winter (seasonal-effects.tsx says when): flakes
// drifting down and swaying, as in the owner's portfolio (portfolio-dex,
// components/seasonal-particles.tsx). Every flake is a dot that two CSS
// animations move (styles/smissmas/winter-and-snow.css). The browser runs
// those without the page's main thread, and stops them in a hidden tab. A
// canvas drawn again on every frame kept a phone busy for as long as it
// snowed (#322).

import { type CSSProperties, useEffect, useState } from "react";

type Range = readonly [number, number];

export interface Flake {
	alpha: number;
	/** Seconds from the top of the screen to the bottom. */
	fall: number;
	/** How far into its fall the flake starts, in seconds. */
	fallen: number;
	id: number;
	size: number;
	sway: number;
	/** How far into its sway the flake starts, in seconds. */
	swayed: number;
	/** Where it falls, as a part of the screen's width. */
	x: number;
}

const SIZE: Range = [1, 3.2];
const SPEED: Range = [18, 52];
const SWAY: Range = [8, 28];
const ALPHA: Range = [0.35, 0.85];
/** From one side to the other and back; twice the time in the CSS. */
const SWAY_SECONDS = 5.2;
/** The portfolio's count on a desktop; a phone gets fewer. */
const MAX_FLAKES = 50;
const PHONE_FLAKES = 22;
const MIN_FLAKES = 12;
/** Roughly one flake per this many square pixels, up to the cap. */
const AREA_PER_FLAKE = 26_000;
/** A flake starts this far above the screen and ends this far below it. */
const MARGIN = 10;
/**
 * The snow waits this long after the page has loaded, and then for an idle
 * moment, so it takes nothing from the first paint on a phone.
 */
const SNOW_START_DELAY_MS = 2500;
const SNOW_IDLE_TIMEOUT_MS = 2000;

/** Calls `run` once the page has loaded and the browser is idle. */
function afterLoadAndIdle(run: () => void): () => void {
	let timer = 0;
	let idle = 0;
	let done = false;
	const fire = () => {
		if (!done) {
			done = true;
			run();
		}
	};
	const schedule = () => {
		timer = window.setTimeout(() => {
			if ("requestIdleCallback" in window) {
				idle = window.requestIdleCallback(fire, {
					timeout: SNOW_IDLE_TIMEOUT_MS,
				});
			} else {
				fire();
			}
		}, SNOW_START_DELAY_MS);
	};
	if (document.readyState === "complete") {
		schedule();
	} else {
		window.addEventListener("load", schedule, { once: true });
	}
	return () => {
		done = true;
		window.removeEventListener("load", schedule);
		window.clearTimeout(timer);
		if (idle && "cancelIdleCallback" in window) {
			window.cancelIdleCallback(idle);
		}
	};
}

const between = ([min, max]: Range) => min + Math.random() * (max - min);

function newFlake(id: number, height: number): Flake {
	const fall = (height + 2 * MARGIN) / between(SPEED);
	return {
		alpha: between(ALPHA),
		fall,
		fallen: Math.random() * fall,
		id,
		size: between(SIZE),
		sway: between(SWAY),
		swayed: Math.random() * SWAY_SECONDS,
		x: Math.random(),
	};
}

/** The flakes for a screen of this size. Those that fall already stay. */
export function flakesFor(
	falling: Flake[],
	screen: { height: number; phone: boolean; width: number }
): Flake[] {
	const target = Math.min(
		screen.phone ? PHONE_FLAKES : MAX_FLAKES,
		Math.max(
			MIN_FLAKES,
			Math.round((screen.width * screen.height) / AREA_PER_FLAKE)
		)
	);
	if (falling.length === target) {
		return falling;
	}
	const kept = falling.slice(0, target);
	for (let id = kept.length; id < target; id++) {
		kept.push(newFlake(id, screen.height));
	}
	return kept;
}

function flakeStyle(flake: Flake): CSSProperties {
	return {
		"--sway": `${flake.sway}px`,
		animationDelay: `${-flake.fallen}s, ${-flake.swayed}s`,
		animationDuration: `${flake.fall}s, ${SWAY_SECONDS / 2}s`,
		height: flake.size * 2,
		left: `${flake.x * 100}%`,
		opacity: flake.alpha,
		width: flake.size * 2,
	} as CSSProperties;
}

export function Snowfall() {
	const [flakes, setFlakes] = useState<Flake[]>([]);

	useEffect(() => {
		const fill = () => {
			const width = window.innerWidth;
			const phone =
				width <= 760 || window.matchMedia("(pointer: coarse)").matches;
			setFlakes((falling) =>
				flakesFor(falling, { height: window.innerHeight, phone, width })
			);
		};
		let started = false;
		let resizeTimer = 0;
		const onResize = () => {
			if (started) {
				window.clearTimeout(resizeTimer);
				resizeTimer = window.setTimeout(fill, 150);
			}
		};
		const cancelStart = afterLoadAndIdle(() => {
			started = true;
			fill();
		});
		window.addEventListener("resize", onResize);
		return () => {
			cancelStart();
			window.clearTimeout(resizeTimer);
			window.removeEventListener("resize", onResize);
		};
	}, []);

	return (
		<div aria-hidden="true" className="xm-snow">
			{flakes.map((flake) => (
				<i key={flake.id} style={flakeStyle(flake)} />
			))}
		</div>
	);
}
