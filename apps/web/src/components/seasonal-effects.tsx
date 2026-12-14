"use client";

// The season's holiday dress, mounted once in the layout. It marks <html>
// with the season's theme (data-season="winter"), which the festive rules in
// smissmas.css key on, and in winter it lets it snow.
//
// The snow is the seasonal particle canvas from the owner's portfolio
// (portfolio-dex, components/seasonal-particles.tsx), cut down to one kind of
// particle: flakes drifting down and swaying. It is light on purpose: one
// canvas, fewer flakes on a phone, no frames until the page has loaded and
// gone idle, no frames while the tab is hidden, and
// none at all for visitors who ask for less motion, in low performance mode,
// or once it is turned off with the snowflake next to the speaker.

import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useLowPerf } from "@/lib/low-perf/store";
import { REDUCED_MOTION_QUERY } from "@/lib/reduced-motion";
import { publishSeasonTheme, setSnowOff, useSeasonTheme } from "./season-theme";

import "../styles/smissmas.css";

function usePrefersReducedMotion(): boolean {
	const [reduced, setReduced] = useState(false);
	useEffect(() => {
		const query = window.matchMedia(REDUCED_MOTION_QUERY);
		setReduced(query.matches);
		const onChange = () => setReduced(query.matches);
		query.addEventListener("change", onChange);
		return () => query.removeEventListener("change", onChange);
	}, []);
	return reduced;
}

/** Mounted once, in the layout. */
export function SeasonalEffects() {
	const { snowOff, theme } = useSeasonTheme();
	const lowPerf = useLowPerf().on;
	const reduced = usePrefersReducedMotion() || lowPerf;

	useEffect(() => {
		const root = document.documentElement;
		root.dataset.season = theme;
		return () => {
			delete root.dataset.season;
		};
	}, [theme]);

	// No snow over the upgrade pick: it is a quick choice in the in-game
	// window, and flakes drifting over the item text only get in the way.
	const quiet = usePathname() === "/pick";

	return theme === "winter" && !snowOff && !reduced && !quiet ? (
		<Snowfall />
	) : null;
}

type Range = readonly [number, number];

interface Flake {
	alpha: number;
	phase: number;
	size: number;
	speed: number;
	sway: number;
	x: number;
	y: number;
}

// Cream, not paper white: the site's own off-white, so the snow sits in the
// painting instead of on the glass.
const FLAKE_COLOR = "246, 236, 210";
const SIZE: Range = [1, 3.2];
const SPEED: Range = [18, 52];
const SWAY: Range = [8, 28];
const ALPHA: Range = [0.35, 0.85];
/** The portfolio's count on a desktop; a phone gets fewer. */
const MAX_FLAKES = 50;
const PHONE_FLAKES = 22;
/** Roughly one flake per this many square pixels, up to the cap. */
const AREA_PER_FLAKE = 26_000;
/**
 * The snow waits this long after the page has loaded, and then for an idle
 * moment: a frame of snow every 16 ms while the page is still starting up
 * takes the main thread from the first paint on a phone.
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

function Snowfall() {
	const canvasRef = useRef<HTMLCanvasElement>(null);

	useEffect(() => {
		const canvas = canvasRef.current;
		const ctx = canvas?.getContext("2d");
		if (!(canvas && ctx)) {
			return;
		}
		// Above 1.5 nobody can tell, and the GPU can.
		const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
		let width = 0;
		let height = 0;
		let flakes: Flake[] = [];

		const spawn = (scattered: boolean): Flake => ({
			alpha: between(ALPHA),
			phase: Math.random() * Math.PI * 2,
			size: between(SIZE),
			speed: between(SPEED),
			sway: between(SWAY),
			x: Math.random() * width,
			y: scattered ? Math.random() * height : -10,
		});

		const resize = () => {
			width = window.innerWidth;
			height = window.innerHeight;
			canvas.width = Math.round(width * dpr);
			canvas.height = Math.round(height * dpr);
			ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
			const phone =
				width <= 760 || window.matchMedia("(pointer: coarse)").matches;
			const target = Math.min(
				phone ? PHONE_FLAKES : MAX_FLAKES,
				Math.max(12, Math.round((width * height) / AREA_PER_FLAKE))
			);
			flakes =
				flakes.length > target
					? flakes.slice(0, target)
					: [
							...flakes,
							...Array.from({ length: target - flakes.length }, () =>
								spawn(true)
							),
						];
		};
		resize();

		let frame = 0;
		let last = performance.now();
		let started = false;

		const tick = (now: number) => {
			const dt = Math.min((now - last) / 1000, 0.05);
			last = now;
			ctx.clearRect(0, 0, width, height);
			ctx.fillStyle = `rgb(${FLAKE_COLOR})`;
			for (let i = 0; i < flakes.length; i++) {
				const flake = flakes[i];
				if (!flake) {
					continue;
				}
				flake.y += flake.speed * dt;
				flake.phase += dt * 1.2;
				if (flake.y > height + 10) {
					flakes[i] = spawn(false);
					continue;
				}
				const x = flake.x + Math.sin(flake.phase) * flake.sway;
				ctx.globalAlpha = flake.alpha;
				ctx.beginPath();
				ctx.arc(x, flake.y, flake.size, 0, Math.PI * 2);
				ctx.fill();
			}
			frame = requestAnimationFrame(tick);
		};

		const start = () => {
			if (!started) {
				return;
			}
			cancelAnimationFrame(frame);
			last = performance.now();
			frame = requestAnimationFrame(tick);
		};

		// A hidden tab draws nothing: browsers slow rAF there, this stops it.
		const onVisibility = () => {
			if (document.hidden) {
				cancelAnimationFrame(frame);
			} else {
				start();
			}
		};

		let resizeTimer = 0;
		const onResize = () => {
			window.clearTimeout(resizeTimer);
			resizeTimer = window.setTimeout(resize, 150);
		};

		const cancelStart = afterLoadAndIdle(() => {
			started = true;
			if (!document.hidden) {
				start();
			}
		});
		document.addEventListener("visibilitychange", onVisibility);
		window.addEventListener("resize", onResize);
		return () => {
			cancelStart();
			cancelAnimationFrame(frame);
			window.clearTimeout(resizeTimer);
			document.removeEventListener("visibilitychange", onVisibility);
			window.removeEventListener("resize", onResize);
		};
	}, []);

	// biome-ignore lint/a11y/noAriaHiddenOnFocusable: a canvas is never focusable; aria-hidden keeps the drawn effect out of the reading order
	return <canvas aria-hidden="true" className="xm-snow" ref={canvasRef} />;
}

/**
 * The snowflake next to the speaker: snow on or off, kept on this device.
 * The portal passes the theme its snapshot carries, which is how the API's
 * theme reaches the rest of the site. Shows only while it snows can.
 */
export function SnowToggle({ theme }: { theme?: unknown }) {
	const { snowOff, theme: shown } = useSeasonTheme();
	const lowPerf = useLowPerf().on;
	const reduced = usePrefersReducedMotion() || lowPerf;

	useEffect(() => {
		publishSeasonTheme(theme);
	}, [theme]);

	if (shown !== "winter" || reduced) {
		return null;
	}
	return (
		<button
			aria-label={
				snowOff ? "Snow is off. Let it snow" : "Snow is on. Stop the snow"
			}
			aria-pressed={!snowOff}
			className={`rn-sound xm-snow-toggle ${snowOff ? "is-off" : ""}`}
			data-testid="snow-toggle"
			onClick={() => setSnowOff(!snowOff)}
			title={snowOff ? "Snow off" : "Snow on"}
			type="button"
		>
			<svg aria-hidden="true" viewBox="0 0 24 24">
				<path
					className="rn-sound__mark"
					d="M12 2.5v19M3.8 7.25l16.4 9.5M3.8 16.75l16.4-9.5M9.2 3.9 12 6.3l2.8-2.4M9.2 20.1 12 17.7l2.8 2.4M3.6 10.4l3.5-1.2-.7-3.6M20.4 13.6l-3.5 1.2.7 3.6M3.6 13.6l3.5 1.2-.7 3.6M20.4 10.4l-3.5-1.2.7-3.6"
				/>
				{snowOff ? (
					<path className="rn-sound__mark xm-snow-toggle__off" d="M4 4l16 16" />
				) : null}
			</svg>
		</button>
	);
}
