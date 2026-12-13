import type { CSSProperties } from "react";

import type { ChargedTierId } from "./charged-facts";

// Cartoon fire for the charged robots: flat flame tongues with an ink
// outline, each flickering on its own beat (update-more/charged.css). The
// higher the charge, the more tongues, the taller they burn and the more
// embers fly.
// "back" burns behind the robot; "front" licks at its feet.

type Tier = ChargedTierId;

/** One tongue: centre x, height, width, lean (flip) and its beat. */
interface Tongue {
	d: number;
	flip?: boolean;
	h: number;
	t: number;
	w: number;
	x: number;
}

// A flame tongue in a 100 x 160 box, its base along the bottom edge.
const TONGUE =
	"M50 160C18 160 4 134 14 106C22 84 38 78 36 52C35 38 30 28 22 16C46 24 62 46 64 70C66 84 62 92 70 96C76 88 76 78 74 70C90 86 98 110 92 130C86 150 72 160 50 160Z";

const BACK: Record<Tier, Tongue[]> = {
	chaos: [
		{ d: 0.15, flip: true, h: 120, t: 0.7, w: 62, x: 34 },
		{ d: 0.45, h: 190, t: 0.85, w: 86, x: 72 },
		{ d: 0.05, flip: true, h: 250, t: 0.95, w: 104, x: 112 },
		{ d: 0.3, h: 296, t: 1.05, w: 124, x: 150 },
		{ d: 0.6, flip: true, h: 255, t: 0.9, w: 104, x: 190 },
		{ d: 0.25, h: 195, t: 0.8, w: 86, x: 228 },
		{ d: 0.5, flip: true, h: 125, t: 0.72, w: 62, x: 266 },
	],
	megacharged: [
		{ d: 0.2, flip: true, h: 120, t: 0.8, w: 70, x: 62 },
		{ d: 0.5, h: 185, t: 0.9, w: 96, x: 105 },
		{ d: 0, h: 240, t: 1, w: 120, x: 150 },
		{ d: 0.35, flip: true, h: 190, t: 0.85, w: 96, x: 196 },
		{ d: 0.1, h: 125, t: 0.75, w: 70, x: 240 },
	],
	overcharged: [
		{ d: 0.3, flip: true, h: 100, t: 0.8, w: 70, x: 108 },
		{ d: 0, h: 160, t: 0.95, w: 100, x: 150 },
		{ d: 0.45, h: 105, t: 0.75, w: 70, x: 192 },
	],
};

/** Short tongues at the robot's feet, so it stands in the fire. */
const FRONT: Record<Tier, Tongue[]> = {
	chaos: [
		{ d: 0.3, flip: true, h: 70, t: 0.65, w: 56, x: 70 },
		{ d: 0, h: 100, t: 0.8, w: 70, x: 115 },
		{ d: 0.5, flip: true, h: 112, t: 0.85, w: 76, x: 160 },
		{ d: 0.2, h: 92, t: 0.75, w: 68, x: 205 },
		{ d: 0.4, flip: true, h: 64, t: 0.6, w: 54, x: 245 },
	],
	megacharged: [
		{ d: 0.1, h: 70, t: 0.7, w: 60, x: 95 },
		{ d: 0.4, flip: true, h: 90, t: 0.8, w: 70, x: 150 },
		{ d: 0.25, h: 66, t: 0.65, w: 60, x: 205 },
	],
	overcharged: [
		{ d: 0.2, h: 54, t: 0.7, w: 54, x: 125 },
		{ d: 0.5, flip: true, h: 48, t: 0.65, w: 50, x: 178 },
	],
};

/** Embers drifting up: x, start height, sideways drift, delay. */
const EMBERS: Record<Tier, [number, number, number, number][]> = {
	chaos: [
		[80, 170, -18, 0],
		[130, 90, -8, 0.5],
		[170, 40, 10, 1],
		[220, 150, 16, 0.3],
		[150, 120, 4, 1.4],
		[100, 60, -12, 1.8],
	],
	megacharged: [
		[110, 140, -14, 0],
		[180, 120, 12, 0.7],
		[150, 70, -6, 1.3],
	],
	overcharged: [],
};

export function ChargedFlame({
	layer,
	tier,
}: {
	layer: "back" | "front";
	tier: Tier;
}) {
	const tongues = (layer === "back" ? BACK : FRONT)[tier];
	const embers = layer === "back" ? EMBERS[tier] : [];
	return (
		<svg
			aria-hidden="true"
			className={`s0-flame s0-flame--${layer}`}
			preserveAspectRatio="xMidYMax meet"
			viewBox="0 0 300 300"
		>
			{tongues.map((tongue) => (
				<g
					key={`${tongue.x}-${tongue.h}`}
					transform={`translate(${tongue.x - tongue.w / 2} ${300 - tongue.h}) scale(${tongue.w / 100} ${tongue.h / 160})`}
				>
					<g
						className="s0-flame__lick"
						style={
							{ "--d": `${-tongue.d}s`, "--t": `${tongue.t}s` } as CSSProperties
						}
					>
						<g
							transform={
								tongue.flip ? "translate(100 0) scale(-1 1)" : undefined
							}
						>
							<path
								className="s0-flame__outer"
								d={TONGUE}
								vectorEffect="non-scaling-stroke"
							/>
							<path
								className="s0-flame__mid"
								d={TONGUE}
								transform="translate(50 160) scale(0.7) translate(-50 -160)"
							/>
							<path
								className="s0-flame__core"
								d={TONGUE}
								transform="translate(50 160) scale(0.42) translate(-50 -160)"
							/>
						</g>
					</g>
				</g>
			))}
			{embers.map(([x, y, dx, delay]) => (
				<circle
					className="s0-flame__ember"
					cx={x}
					cy={300 - y}
					key={`${x}-${y}`}
					r="5"
					style={{ "--d": `${-delay}s`, "--dx": `${dx}px` } as CSSProperties}
				/>
			))}
		</svg>
	);
}
