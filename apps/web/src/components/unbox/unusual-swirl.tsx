"use client";

// The Unusual swirl of an item card: a small canvas each side of the item.

import { useEffect, useRef } from "react";

import { prefersReducedMotion } from "@/lib/reduced-motion";

type Rgb = readonly [number, number, number];

function parseRgb(value: string): Rgb {
	const parts = value.match(/[\d.]+/g)?.map(Number) ?? [];
	return [parts[0] ?? 166, parts[1] ?? 107, parts[2] ?? 208];
}

function mix(a: Rgb, b: Rgb, amount: number): string {
	const channel = (index: 0 | 1 | 2) =>
		Math.round(a[index] + (b[index] - a[index]) * amount);
	return `rgb(${channel(0)}, ${channel(1)}, ${channel(2)})`;
}

interface Mote {
	angle: number;
	colour: number;
	height: number;
	radius: number;
	size: number;
	speed: number;
}

interface Ember {
	age: number;
	colour: number;
	drift: number;
	life: number;
	size: number;
	x: number;
}

/** Motes orbit the item on a tilted ring, passing behind it and in front;
 * embers drift up through it. In the item's quality colour, two shades. */
export function UnusualSwirl() {
	const back = useRef<HTMLCanvasElement>(null);
	const front = useRef<HTMLCanvasElement>(null);

	useEffect(() => {
		const behind = back.current;
		const ahead = front.current;
		const backPen = behind?.getContext("2d");
		const frontPen = ahead?.getContext("2d");
		if (!(behind && ahead && backPen && frontPen)) {
			return;
		}
		const base = parseRgb(getComputedStyle(behind).color);
		const colours = [
			mix(base, [255, 255, 255], 0.5),
			mix(base, [255, 255, 255], 0.15),
			mix(base, [20, 10, 30], 0.3),
		];
		let size = 0;
		const scale = Math.min(2, window.devicePixelRatio || 1);
		function fit() {
			const next = behind?.clientWidth ?? 0;
			if (next === size || !behind || !ahead) {
				return;
			}
			size = next;
			for (const canvas of [behind, ahead]) {
				canvas.width = Math.round(size * scale);
				canvas.height = Math.round(size * scale);
			}
		}
		fit();

		const motes: Mote[] = Array.from({ length: 30 }, (_, index) => ({
			angle: (index / 30) * Math.PI * 2 + (index % 3) * 0.4,
			colour: index % 3,
			height: ((index * 37) % 11) / 11 - 0.3,
			radius: 0.3 + ((index * 17) % 10) / 70,
			size: 1.4 + ((index * 23) % 10) / 4,
			speed: 1.1 + ((index * 13) % 10) / 12,
		}));
		const embers: Ember[] = Array.from({ length: 12 }, (_, index) => ({
			age: (index / 12) * 2.4,
			colour: index % 3,
			drift: ((index * 31) % 10) / 10 - 0.5,
			life: 2.4,
			size: 1.2 + ((index * 7) % 5) / 3,
			x: ((index * 41) % 100) / 100 - 0.5,
		}));

		function draw(time: number) {
			fit();
			if (!(backPen && frontPen) || size === 0) {
				return;
			}
			const unit = size * scale;
			const centre = unit / 2;
			for (const pen of [backPen, frontPen]) {
				pen.clearRect(0, 0, unit, unit);
			}
			const seconds = time / 1000;
			for (const mote of motes) {
				const angle = mote.angle + seconds * mote.speed;
				// A short tail of fading dots behind each mote.
				for (let tail = 0; tail < 4; tail += 1) {
					const at = angle - tail * 0.09;
					const depth = Math.sin(at);
					const pen = depth >= 0 ? frontPen : backPen;
					const x = centre + Math.cos(at) * mote.radius * unit;
					const y =
						centre +
						depth * mote.radius * unit * 0.32 +
						mote.height * unit * 0.22;
					pen.globalAlpha = (1 - tail * 0.24) * (0.55 + depth * 0.35);
					pen.fillStyle = colours[mote.colour] ?? colours[0] ?? "#a66bd0";
					pen.beginPath();
					pen.arc(
						x,
						y,
						Math.max(
							0.4,
							mote.size * scale * (1 - tail * 0.2) * (0.8 + depth * 0.25)
						),
						0,
						Math.PI * 2
					);
					pen.fill();
				}
			}
			for (const ember of embers) {
				const t = ((ember.age + seconds) % ember.life) / ember.life;
				const x =
					centre +
					(ember.x * 0.6 + Math.sin(t * Math.PI * 2 + ember.drift * 6) * 0.05) *
						unit;
				const y = centre + (0.32 - t * 0.7) * unit;
				const pen = ember.colour === 0 ? frontPen : backPen;
				pen.globalAlpha = Math.sin(t * Math.PI) * 0.85;
				pen.fillStyle = colours[ember.colour] ?? "#a66bd0";
				pen.beginPath();
				pen.arc(x, y, ember.size * scale * (1 - t * 0.5), 0, Math.PI * 2);
				pen.fill();
			}
			backPen.globalAlpha = 1;
			frontPen.globalAlpha = 1;
		}

		if (prefersReducedMotion()) {
			draw(0);
			return;
		}
		let frame = requestAnimationFrame(function tick(time) {
			draw(time);
			frame = requestAnimationFrame(tick);
		});
		return () => cancelAnimationFrame(frame);
	}, []);

	return (
		<>
			{/* biome-ignore lint/a11y/noAriaHiddenOnFocusable: a canvas is never focusable; aria-hidden keeps the drawn effect out of the reading order */}
			<canvas
				aria-hidden="true"
				className="ub-swirl"
				data-layer="back"
				ref={back}
			/>
			{/* biome-ignore lint/a11y/noAriaHiddenOnFocusable: a canvas is never focusable; aria-hidden keeps the drawn effect out of the reading order */}
			<canvas
				aria-hidden="true"
				className="ub-swirl"
				data-layer="front"
				ref={front}
			/>
		</>
	);
}
