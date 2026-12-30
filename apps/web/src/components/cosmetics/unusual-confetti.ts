// Party Confetti, the unusual effect of the fifth birthday crate: TF2's
// birthday confetti thrown up from the hat, turning over as it comes down
// round the avatar. The colours are those of the crate's own picture
// (portal/birthday-view-art.tsx).

import type { UnusualEffect } from "./unusual-effects";

const COLORS = ["#b8383b", "#5885a2", "#f2c14e", "#f3e3c3"];
const TAU = Math.PI * 2;
/** Seconds between two bursts, and the paper in each. */
const BURST_SECONDS = 0.8;
const BURST_PAPERS = 16;
const GRAVITY = 130;
/** Paper falls slowly: it never gets faster than this. */
const FALL_SPEED = 58;

interface Paper {
	color: string;
	/** How far it has turned over, which makes it look thin and wide. */
	flip: number;
	front: boolean;
	life: number;
	max: number;
	spin: number;
	turn: number;
	vx: number;
	vy: number;
	x: number;
	y: number;
}

export function confetti(
	rand: () => number,
	head: { x: number; y: number }
): UnusualEffect {
	const between = (a: number, b: number) => a + rand() * (b - a);
	let papers: Paper[] = [];
	let wait = 0;
	const burst = () => {
		for (let n = 0; n < BURST_PAPERS; n++) {
			papers.push({
				color: COLORS[n % COLORS.length] ?? "#f2c14e",
				flip: between(0, TAU),
				front: n % 4 === 0,
				life: 0,
				max: between(1.8, 2.8),
				spin: between(4, 9),
				turn: between(0, TAU),
				vx: between(-95, 95),
				vy: between(-130, -60),
				x: head.x + between(-24, 24),
				y: head.y + between(-14, 0),
			});
		}
	};
	const draw = (ctx: CanvasRenderingContext2D, front: boolean) => {
		for (const paper of papers) {
			if (paper.front !== front) {
				continue;
			}
			ctx.save();
			ctx.globalAlpha = Math.min(1, (paper.max - paper.life) * 2);
			ctx.translate(paper.x, paper.y);
			ctx.rotate(paper.turn);
			ctx.scale(1, 0.25 + 0.75 * Math.abs(Math.cos(paper.flip)));
			ctx.fillStyle = paper.color;
			ctx.fillRect(-3, -5, 6, 10);
			ctx.restore();
		}
	};
	return {
		back(ctx) {
			draw(ctx, false);
		},
		front(ctx) {
			draw(ctx, true);
		},
		step(dt) {
			wait -= dt;
			if (wait <= 0) {
				wait += BURST_SECONDS;
				burst();
			}
			for (const paper of papers) {
				paper.life += dt;
				paper.vy = Math.min(FALL_SPEED, paper.vy + GRAVITY * dt);
				paper.vx *= 1 - 0.8 * dt;
				paper.x += paper.vx * dt;
				paper.y += paper.vy * dt;
				paper.flip += paper.spin * dt;
				paper.turn += paper.spin * 0.25 * dt;
			}
			papers = papers.filter((paper) => paper.life < paper.max);
		},
	};
}
