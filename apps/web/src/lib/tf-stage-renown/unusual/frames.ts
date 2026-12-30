// Which picture of a sprite sheet a particle shows at its age.

import type { Draw, Sheet } from "./effect";

/** Left, top, right and bottom on the texture, from 0 to 1. */
export type Rect = readonly number[];

export interface Shown {
	/** The picture it goes over into, and how far it is on the way. */
	mix: number;
	next: Rect;
	now: Rect;
}

export const WHOLE: Rect = [0, 0, 1, 1];
const PLAIN: Shown = { mix: 0, next: WHOLE, now: WHOLE };

/**
 * The picture for a particle of `age` seconds that lives `life`. TF2 plays an
 * animation once in a life (`fit`), at frames a second (`fps`) or at whole
 * animations a second, and blends each frame into the next one unless the
 * material says `jump`.
 */
export function shownAt(
	sheet: Sheet | undefined,
	{ fit, fps, jump, rate = 0 }: Draw,
	sequence: number,
	age: number,
	life: number
): Shown {
	const playing = sheet?.[sequence] ?? sheet?.[0];
	const count = playing?.frames.length ?? 0;
	if (!playing || count === 0) {
		return PLAIN;
	}
	let cycles = age * rate;
	if (fit) {
		cycles = life > 0 ? age / life : 0;
	} else if (fps) {
		cycles /= count;
	}
	const ends = Boolean(playing.once) || Boolean(fit);
	cycles = ends ? Math.min(Math.max(cycles, 0), 1) : cycles - Math.floor(cycles);
	let total = 0;
	for (const [lasts = 0] of playing.frames) {
		total += lasts;
	}
	let left = cycles * total;
	let index = 0;
	while (index < count - 1 && left >= (playing.frames[index]?.[0] ?? 0)) {
		left -= playing.frames[index]?.[0] ?? 0;
		index += 1;
	}
	const frame = playing.frames[index] ?? [];
	const after =
		playing.frames[ends ? Math.min(index + 1, count - 1) : (index + 1) % count];
	const lasts = frame[0] || 1;
	return {
		mix: jump ? 0 : Math.min(left / lasts, 1),
		next: after?.slice(1) ?? WHOLE,
		now: frame.length === 5 ? frame.slice(1) : WHOLE,
	};
}
