// When a killstreak sheen runs along a gun, and how bright it is: one pass
// every few seconds, then the gun rests in its own paint, as in the game.
// The Store's tiles (sheen-stage.ts) and the weapon in a merc's hands
// (lib/tf-stage-renown/held-sheen.ts) keep the same time.

/** One pass of the sheen and the rest after it, in seconds. */
export const SHEEN_PERIOD = 3;
/** The share of a period the sheen spends crossing the gun: about a second,
 * then the gun rests in its stock paint, as in the game. */
const SWEEP = 0.36;
/** How far past each end of the gun the sheen starts and stops (the gun is
 * one unit long, centred). */
const REACH = 0.7;

/** Where the sheen is along the gun, and its strength (0 to 1). */
export interface SheenMoment {
	at: number;
	power: number;
}

/** Where a still sheen rests (reduced motion): just past the middle, on the
 * receiver. */
export const STILL_SHEEN: Readonly<SheenMoment> = { at: 0.08, power: 0.8 };

/** Where the sheen is and how bright, at a point in its period (0 to 1). */
export function sheenAt(turn: number): SheenMoment {
	if (turn >= SWEEP) {
		return { at: REACH, power: 0 };
	}
	const pass = turn / SWEEP;
	return {
		at: -REACH + 2 * REACH * pass,
		// It fades in and out at the ends, so it never pops.
		power: Math.sin(Math.PI * pass) ** 0.6,
	};
}
