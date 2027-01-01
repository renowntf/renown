// The measures of the squad lineup's stage (lineup-stage.ts): how far the
// camera looks down, how tall each class stands, how a merc turns and where
// it stands in its row, and what the stage is given and answers. Plain
// numbers and types, no three.js, so the HTML over the stage (lineup-heads,
// lineup-marks) and the lobby's map (map-backdrop.tsx) line up with it
// without loading the stage.

import type { LookAim } from "@renown/game-data";

import type { StageFigure } from "./lineup-stage-kit";
import type { StagePair } from "./lineup-stage-pairs";
import type { StageTaunt } from "./lineup-stage-taunts";

/** How far the camera looks down on the stage. */
export const STAGE_TILT = (9 * Math.PI) / 180;
/** sin(STAGE_TILT): how far up the screen one unit of depth moves a merc's
 * feet, in columns. squad.css repeats it as 0.1564. */
export const TILT_SIN = Math.sin(STAGE_TILT);

/** Room at each end of the row, in columns, so a Heavy's minigun at the end
 * stays in the room. squad.css repeats it. */
export const STAGE_MARGIN = 0.3;

/** How far back each rank stands, in stage units, so a front-rank merc's
 * hat or rifle covers the rank behind rather than the other way. How much
 * smaller and higher a rank shows is lineup-rows.ts (RANK_SCALE, RANK_LIFT),
 * which squad.css follows. */
export const ROW_BACK = 3;

/** A Medic's height in stage units; one column is one unit wide. */
export const MERC_HEIGHT = 1.28;

/** How tall each class stands next to the others, a Medic being 1. */
export const CLASS_HEIGHTS: Readonly<Record<string, number>> = {
	demoman: 0.97,
	engineer: 0.9,
	heavy: 1.07,
	medic: 1,
	pyro: 0.97,
	scout: 0.94,
	sniper: 1.02,
	soldier: 0.98,
	spy: 1,
};

/** The merc in front stands this much taller (and a step closer). */
export const FORWARD_SCALE = 1.06;

/** How far a merc turns: the three-quarter way of TF2's loadout. Which way
 * depends on where it stands (lineup-rows.ts facingYaw). The
 * Heavy's stand pose points the minigun at the camera, so he turns further
 * and it reads side-on (merc-stage.tsx does the same). */
export const STAGE_YAW = -0.38;
export const CLASS_YAW: Partial<Readonly<Record<string, number>>> = {
	heavy: -0.62,
};

/** Where a merc stands in its row, front to back: the merc in front a step
 * forward, the others in a small stagger. */
export function columnDepth(spot: number, forward: boolean): number {
	if (forward) {
		return 0.5;
	}
	return spot % 2 === 0 ? 0 : -0.24;
}

export interface StageLayout {
	/** The widest a column may get, in pixels: the room is as wide as the
	 * canvas, and a short lineup stands in its middle. */
	maxColumnPx: number;
	/** The longest row, in columns. */
	perRow: number;
	/** Pixels from the bottom of the canvas to the feet of a front-row merc
	 * at depth 0; also the plates' floor under every row. */
	feetPx: number;
	/** How much higher each rank behind stands than RANK_LIFT, in pixels:
	 * the room the name tags over the rank in front take (the home lobby). */
	rankLiftPx?: number;
}

/** Where a merc's head is on the canvas, for the name tag that hangs over
 * it (lineup-heads.tsx). */
export interface StageHead {
	/** True while a taunt moves the merc about. */
	busy: boolean;
	/** The place it stands in. */
	column: number;
	/** How far a hat stands over the bare head, in pixels. */
	crown: number;
	/** True while it stands with its partner, in front of the row. */
	paired: boolean;
	/** The top of the bare head, in CSS pixels from the canvas's left... */
	x: number;
	/** ...and from its top. */
	y: number;
}

export interface LineupStage {
	/** Where the merc in a place looks to see a point of the window; null
	 * when it has no model on stage. */
	aimTo: (column: number, clientX: number, clientY: number) => LookAim | null;
	dispose: () => void;
	/** Which places turn their head, and where to. It replaces what was
	 * asked before: a place left out goes back to its pose. */
	look: (aims: ReadonlyMap<number, LookAim>) => void;
	/** Tells where every merc's head is each time a frame is drawn, so a
	 * name tag follows the head as it breathes or taunts. One listener;
	 * null stops it. */
	onHeads: (listener: ((heads: readonly StageHead[]) => void) | null) => void;
	/**
	 * Plays a partner taunt on two mercs, face to face and in time. With one
	 * of them not on stage the other plays its opening move alone.
	 */
	playPair: (
		starter: number,
		joiner: number,
		pair: StagePair
	) => Promise<boolean>;
	/**
	 * Plays a taunt on the merc in a place: out of the stand pose, the taunt,
	 * then back. Answers false when that merc has no model on stage or the
	 * taunt has no animation for its class.
	 */
	playTaunt: (column: number, taunt: StageTaunt) => Promise<boolean>;
	/** Stands these mercs up; answers the places that got their model.
	 * `onStood` is told of those who stand while others are on their way. */
	setFigures: (
		figures: readonly StageFigure[],
		layout: StageLayout,
		onStood?: (columns: readonly number[]) => void
	) => Promise<readonly number[]>;
}
