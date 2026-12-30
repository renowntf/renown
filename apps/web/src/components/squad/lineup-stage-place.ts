// Where each merc stands on the lineup's stage (lineup-stage.ts): his place in
// his rank, or, while he is in a partner taunt, in front of the row with his
// partner (lineup-stage-pairs.ts).

import type * as Three from "three";

import { facingYaw, RANK_LIFT, rankScale } from "./lineup-rows";
import type { Built, StageFigure } from "./lineup-stage-kit";
import { pairShare, settlePairs } from "./lineup-stage-pairs";
import {
	CLASS_HEIGHTS,
	CLASS_YAW,
	columnDepth,
	FORWARD_SCALE,
	MERC_HEIGHT,
	ROW_BACK,
	STAGE_TILT,
	STAGE_YAW,
	type StageLayout,
	TILT_SIN,
} from "./lineup-stage-sizes";

/** How far forward a pair stands: ahead of the merc in front. */
const PAIR_DEPTH = 1;

const between = (from: number, to: number, share: number) =>
	from + (to - from) * share;

/** Gives a merc his place, and answers how wide his shadow is. */
export function placeMerc(
	built: Built,
	figure: StageFigure,
	shadow: Three.Mesh | null
) {
	const rank = rankScale(figure.row);
	const grow = (figure.forward ? FORWARD_SCALE : 1) * figure.scale;
	const tall = MERC_HEIGHT * (CLASS_HEIGHTS[figure.classId] ?? 1) * grow * rank;
	const offset = figure.spot - (figure.rowSize - 1) / 2 + figure.nudge;
	// Each rank is centred on its own, so the rank behind stands in the
	// gaps of the one in front.
	built.place = {
		grow,
		row: figure.row,
		scale: rank,
		shadow,
		size: built.height > 0 ? tall / built.height : 1,
		x: offset * rank,
		// Towards the middle of its row (lineup-rows.ts facingYaw).
		yaw: facingYaw(
			CLASS_YAW[figure.classId] ?? STAGE_YAW,
			offset,
			figure.forward
		),
		z: columnDepth(figure.spot, figure.forward),
	};
	const wide = (figure.forward ? 1.05 : 0.95) * figure.scale * rank;
	shadow?.scale.set(wide, 0.6 * figure.scale * rank, 1);
}

/** Stands each rank behind the one in front: smaller, and higher on
 * screen. The camera has no perspective, so the stage gives the depth
 * itself. How high depends on the column's width in pixels (the plates'
 * floor is in pixels), so this runs on every resize, and on every frame
 * while two mercs are in a taunt together. `half` is half the stage's width,
 * in columns: a pair stays inside it. */
export function arrangeMercs(
	live: readonly Built[],
	layout: StageLayout,
	unit: number,
	half?: number
) {
	settlePairs(live, half);
	for (const { holder, pair, place } of live) {
		const { row, scale, shadow, size, x, yaw, z } = place;
		const back = z * scale - row * ROW_BACK;
		// On screen a point is up by y cos(tilt) - z sin(tilt) columns from
		// the front rank's feet. A rank's feet belong RANK_LIFT columns
		// higher per rank, over a floor that shrinks with the rank.
		const up =
			row * (RANK_LIFT + (layout.rankLiftPx ?? 0) / unit) +
			(layout.feetPx * (scale - 1)) / unit -
			z * scale * TILT_SIN;
		const y = (up + back * TILT_SIN) / Math.cos(STAGE_TILT);
		// A pair stands on the front rank's floor, at height 0.
		const share = pair ? pairShare(pair) : 0;
		const acrossNow = between(x, pair?.x ?? x, share);
		const upNow = between(y, 0, share);
		const backNow = between(back, PAIR_DEPTH, share);
		holder.position.set(acrossNow, upNow, backNow);
		holder.rotation.y = between(yaw, pair?.yaw ?? yaw, share);
		holder.scale.setScalar(between(size, pair?.size ?? size, share));
		shadow?.position.set(acrossNow, upNow + 0.002, backNow);
	}
}
