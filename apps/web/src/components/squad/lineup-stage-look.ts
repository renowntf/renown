// The heads of the lineup's stage (lineup-stage.ts) turned to look somewhere,
// over the pose or clip each merc is in: titan.tf's head turn (lib/tf-stage),
// which measured the neck of every class. A turn is taken off before the pose
// moves on and put back after, so nothing builds up. A merc who starts a
// taunt lets go of his look as the taunt fades in, then has his head to
// himself.

import type { LookAim } from "@renown/game-data";
import type * as Three from "three";

import { withinReach } from "@/lib/tf-stage/gaze";
import { createHeadTurn, type HeadTurn } from "@/lib/tf-stage/head-turn";

import { aimTowards, easeLook, type HeldLook } from "./lineup-look";
import type { Built } from "./lineup-stage-kit";

/** The eyes' height over the head bone, as a share of the way up to the top
 * of the bare head. */
const EYES = 0.45;

export interface StageLooks {
	/** The aim from a merc's eyes to a point of the window. */
	aimTo: (built: Built, clientX: number, clientY: number) => LookAim | null;
	/** Takes the turn off again. Call before a pose, clip or taunt moves the
	 * bones, and before a merc leaves the stage. */
	release: (list: Iterable<Built>) => void;
	/** Turns every head on stage one step on, after the poses moved. */
	turn: (columns: ReadonlyMap<number, Built>, seconds: number) => void;
	/** Which places look where; a place left out goes back to its pose. */
	want: (aims: ReadonlyMap<number, LookAim>) => void;
}

export function createStageLooks(
	THREE: typeof Three,
	canvas: HTMLCanvasElement,
	camera: Three.OrthographicCamera
): StageLooks {
	const heads = new WeakMap<
		Built,
		{ held: HeldLook | null; turn: HeadTurn | null }
	>();
	const at = new THREE.Vector3();
	let wanted: ReadonlyMap<number, LookAim> = new Map();

	function headOf(built: Built) {
		let head = heads.get(built);
		if (!head) {
			const { gaze } = built.merc;
			head = { held: null, turn: gaze ? createHeadTurn(THREE, gaze) : null };
			heads.set(built, head);
		}
		return head;
	}

	return {
		aimTo(built, clientX, clientY) {
			const box = canvas.getBoundingClientRect();
			if (!(built.head && box.height)) {
				return null;
			}
			at.setFromMatrixPosition(built.head.matrixWorld);
			at.y += built.headLift * EYES * built.holder.scale.y;
			at.project(camera);
			// Pixels to a stage unit, which is one column.
			const unit = box.height / (camera.top - camera.bottom);
			return aimTowards(
				(clientX - box.left - ((at.x + 1) / 2) * box.width) / unit,
				(((1 - at.y) / 2) * box.height - (clientY - box.top)) / unit
			);
		},
		release(list) {
			for (const built of list) {
				heads.get(built)?.turn?.release();
			}
		},
		turn(columns, seconds) {
			for (const [column, built] of columns) {
				const aim = built.taunt ? null : (wanted.get(column) ?? null);
				if (!(aim || heads.get(built)?.held)) {
					continue;
				}
				const head = headOf(built);
				if (!head.turn) {
					continue;
				}
				head.held = easeLook(head.held, aim, seconds);
				if (head.held) {
					const { held, turn } = head;
					turn.turn(withinReach(held, turn.frame().chestYaw), held.weight);
				}
			}
		},
		want(aims) {
			wanted = aims;
		},
	};
}
