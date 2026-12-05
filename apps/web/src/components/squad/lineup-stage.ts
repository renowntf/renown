// The squad lineup's WebGL stage: one canvas, one camera, every merc of the
// lineup in their class model wearing their real TF2 loadout (merc-dress.ts)
// and standing in TF2's stand pose for the weapon in their hands, breathing.
// A long squad stands in rows, the way a team photo does: the front row on
// the floor, each row behind it on a riser one row higher.
//
// The camera is orthographic so each merc stands exactly over its place and
// the HTML on the floor (spots, plates, the traced shapes of class-shapes.ts)
// lines up with the models without projecting anything: the view is the
// longest row plus STAGE_MARGIN of a column at each side (or wider, when a
// column would pass maxColumnPx), one column is one unit, the feet of a
// front-row merc at depth z sit `feetPx - z * TILT_SIN * column` pixels from
// the bottom of the set, and each rank behind stands smaller and higher
// (lineup-rows.ts).
//
// No React and no markup here, so a test page can drive it on its own.

import type * as Three from "three";

import { loadMercKit, mercModelUrl } from "../portal/merc-stage";
import { materialsOf } from "../portal/merc-stage-kit";
import { BREATH_SPEED } from "../portal/merc-stage-pose";
import {
	type Built,
	buildMerc,
	disposeMaterial,
	figureKey,
	lightRoom,
	type StageFigure,
	shadowTexture,
} from "./lineup-stage-kit";
import {
	endTaunt,
	type StageTaunt,
	startTaunt,
	stepTaunt,
	tauntClips,
} from "./lineup-stage-taunts";
import { facingYaw, RANK_LIFT, rankScale } from "./lineup-rows";

export type { StageFigure } from "./lineup-stage-kit";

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
const ROW_BACK = 3;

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
	/** The top of the bare head, in CSS pixels from the canvas's left... */
	x: number;
	/** ...and from its top. */
	y: number;
}

export interface LineupStage {
	dispose: () => void;
	/**
	 * Plays a taunt on the merc in a place: out of the stand pose, the taunt,
	 * then back. Answers false when that merc has no model on stage or the
	 * taunt has no animation for its class.
	 */
	/** Tells where every merc's head is each time a frame is drawn, so a
	 * name tag follows the head as it breathes or taunts. One listener;
	 * null stops it. */
	onHeads: (listener: ((heads: readonly StageHead[]) => void) | null) => void;
	playTaunt: (column: number, taunt: StageTaunt) => Promise<boolean>;
	/** Stands these mercs up; answers the places that got their model. */
	setFigures: (
		figures: readonly StageFigure[],
		layout: StageLayout
	) => Promise<readonly number[]>;
}

export async function createLineupStage(
	canvas: HTMLCanvasElement,
	reducedMotion: boolean
): Promise<LineupStage> {
	const { GLTFLoader, MeshoptDecoder, THREE } = await loadMercKit();
	const { clone } = await import("three/examples/jsm/utils/SkeletonUtils.js");

	const renderer = new THREE.WebGLRenderer({
		alpha: true,
		antialias: true,
		canvas,
		powerPreference: "low-power",
	});
	renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
	renderer.outputColorSpace = THREE.SRGBColorSpace;
	renderer.toneMapping = THREE.NeutralToneMapping;

	const scene = new THREE.Scene();
	const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 80);
	const room = await lightRoom(THREE, renderer, scene);

	const crew = new THREE.Group();
	scene.add(crew);
	const shadows = new THREE.Group();
	scene.add(shadows);
	const blob = shadowTexture(THREE);
	const blobGeometry = new THREE.PlaneGeometry(1, 1);
	const blobMaterial = new THREE.MeshBasicMaterial({
		depthWrite: false,
		map: blob,
		transparent: true,
	});

	const loader = new GLTFLoader();
	loader.setMeshoptDecoder(MeshoptDecoder);
	type Gltf = Awaited<ReturnType<typeof loader.loadAsync>>;
	const models = new Map<string, Promise<Gltf | null>>();
	function model(classId: string): Promise<Gltf | null> {
		let pending = models.get(classId);
		if (!pending) {
			pending = loader.loadAsync(mercModelUrl(classId)).catch(() => null);
			models.set(classId, pending);
		}
		return pending;
	}

	let layout: StageLayout = { feetPx: 0, maxColumnPx: 210, perRow: 1 };
	let disposed = false;
	let token = 0;
	/** The mercs on stage now, and built ones off stage for a later call. */
	let live: Built[] = [];
	let spare: Built[] = [];

	/** Stands each rank behind the one in front: smaller, and higher on
	 * screen. The camera has no perspective, so the stage gives the depth
	 * itself. How high depends on the column's width in pixels (the plates'
	 * floor is in pixels), so this runs on every resize. */
	function arrange(unit: number) {
		for (const built of live) {
			const { row, scale, shadow, x, z } = built.place;
			const back = z * scale - row * ROW_BACK;
			// On screen a point is up by y cos(tilt) - z sin(tilt) columns from
			// the front rank's feet. A rank's feet belong RANK_LIFT columns
			// higher per rank, over a floor that shrinks with the rank.
			const up =
				row * (RANK_LIFT + (layout.rankLiftPx ?? 0) / unit) +
				(layout.feetPx * (scale - 1)) / unit -
				z * scale * TILT_SIN;
			const y = (up + back * TILT_SIN) / Math.cos(STAGE_TILT);
			built.holder.position.set(x, y, back);
			shadow?.position.set(x, y + 0.002, back);
		}
	}

	function frame() {
		const { clientWidth, clientHeight } = canvas;
		if (!(clientWidth && clientHeight)) {
			return;
		}
		renderer.setSize(clientWidth, clientHeight, false);
		// One column, one unit: the longest row and its margins fill the
		// view, unless that would make a column wider than maxColumnPx.
		const fit = clientWidth / (Math.max(1, layout.perRow) + 2 * STAGE_MARGIN);
		const unit = Math.min(fit, layout.maxColumnPx);
		const half = clientWidth / (2 * unit);
		const height = clientHeight / unit;
		camera.left = -half;
		camera.right = half;
		camera.top = height / 2;
		camera.bottom = -height / 2;
		// Aim so a front-row merc at depth 0 has its feet feetPx over the
		// bottom edge.
		const middle = (height / 2 - layout.feetPx / unit) / Math.cos(STAGE_TILT);
		camera.position.set(0, middle + 20 * Math.tan(STAGE_TILT), 20);
		camera.lookAt(0, middle, 0);
		camera.updateProjectionMatrix();
		arrange(unit);
	}

	// ---------- Drawing on demand ----------
	let visible = false;
	let queued = 0;
	const clock = new THREE.Clock();
	let gathered = 0;
	const breathAxis = new THREE.Vector3(1, 0, 0);
	const breathTurn = new THREE.Quaternion();
	const animating = () =>
		live.some((built) => built.taunt) ||
		(!reducedMotion &&
			live.some((built) => built.mixer || built.breath.length > 0));
	/** Which place each merc on stage stands in. */
	let columns = new Map<number, Built>();

	const clipOf = tauntClips(loader);
	async function playTaunt(
		column: number,
		taunt: StageTaunt
	): Promise<boolean> {
		const built = columns.get(column);
		if (!built || disposed) {
			return false;
		}
		const clip = await clipOf(built, taunt);
		// The squad may have changed while the file loaded.
		if (!clip || disposed || columns.get(column) !== built) {
			return false;
		}
		startTaunt(THREE, built, clip, taunt, reducedMotion);
		updateLoop();
		requestDraw();
		return true;
	}

	// ---------- Where the heads are ----------
	let headListener: ((heads: readonly StageHead[]) => void) | null = null;
	const headPoint = new THREE.Vector3();
	/** Each merc's head as just drawn: the head bone, up to the top of the
	 * bare head. A model with no head bone answers the top of where it
	 * stands. */
	function reportHeads() {
		const { clientWidth, clientHeight } = canvas;
		if (!(headListener && clientWidth && clientHeight)) {
			return;
		}
		// Pixels to a stage unit, up the screen.
		const unit = clientHeight / (camera.top - camera.bottom);
		const heads: StageHead[] = [];
		for (const [column, built] of columns) {
			const size = built.holder.scale.y;
			if (built.head) {
				headPoint.setFromMatrixPosition(built.head.matrixWorld);
				headPoint.y += built.headLift * size;
			} else {
				headPoint.copy(built.holder.position);
				headPoint.y += built.height * size;
			}
			headPoint.project(camera);
			heads.push({
				busy: built.taunt !== null,
				column,
				crown: built.crown * size * unit * Math.cos(STAGE_TILT),
				x: ((headPoint.x + 1) / 2) * clientWidth,
				y: ((1 - headPoint.y) / 2) * clientHeight,
			});
		}
		headListener(heads);
	}

	function draw() {
		renderer.render(scene, camera);
		reportHeads();
	}
	function requestDraw() {
		if (queued || disposed) {
			return;
		}
		queued = requestAnimationFrame(() => {
			queued = 0;
			draw();
		});
	}
	function loop() {
		// Breathing is slow: 30 frames a second is plenty and halves the work.
		gathered += Math.min(clock.getDelta(), 0.1);
		if (gathered < 1 / 30) {
			return;
		}
		const now = clock.elapsedTime;
		for (const built of live) {
			if (stepTaunt(built, reducedMotion)) {
				continue;
			}
			built.mixer?.update(gathered);
			if (built.breath.length > 0) {
				const wave = Math.sin(now * BREATH_SPEED + built.phase);
				for (const part of built.breath) {
					breathTurn.setFromAxisAngle(breathAxis, part.amount * wave);
					part.bone.quaternion.copy(part.base).multiply(breathTurn);
				}
			}
		}
		gathered = 0;
		draw();
	}
	function updateLoop() {
		const run = visible && !document.hidden && animating() && !disposed;
		if (run) {
			clock.getDelta();
			renderer.setAnimationLoop(loop);
		} else {
			renderer.setAnimationLoop(null);
			if (visible && !disposed) {
				requestDraw();
			}
		}
	}

	const resizeObserver = new ResizeObserver(() => {
		frame();
		requestDraw();
	});
	resizeObserver.observe(canvas);
	const intersection = new IntersectionObserver(([entry]) => {
		visible = Boolean(entry?.isIntersecting);
		updateLoop();
	});
	intersection.observe(canvas);
	const onVisibility = () => updateLoop();
	document.addEventListener("visibilitychange", onVisibility);

	const kit = {
		clone,
		isDisposed: () => disposed,
		loader,
		model,
		reducedMotion,
		THREE,
	};

	function place(built: Built, figure: StageFigure) {
		const rank = rankScale(figure.row);
		const tall =
			MERC_HEIGHT *
			(CLASS_HEIGHTS[figure.classId] ?? 1) *
			(figure.forward ? FORWARD_SCALE : 1) *
			figure.scale *
			rank;
		built.holder.scale.setScalar(built.height > 0 ? tall / built.height : 1);
		// Towards the middle of its row (lineup-rows.ts facingYaw).
		built.holder.rotation.y = facingYaw(
			CLASS_YAW[figure.classId] ?? STAGE_YAW,
			figure.spot - (figure.rowSize - 1) / 2 + figure.nudge,
			figure.forward
		);
		crew.add(built.holder);

		const shadow = new THREE.Mesh(blobGeometry, blobMaterial);
		shadow.rotation.x = -Math.PI / 2;
		const wide = (figure.forward ? 1.05 : 0.95) * figure.scale * rank;
		shadow.scale.set(wide, 0.6 * figure.scale * rank, 1);
		shadows.add(shadow);
		// Each rank is centred on its own, so the rank behind stands in the
		// gaps of the one in front.
		built.place = {
			row: figure.row,
			scale: rank,
			shadow,
			x: (figure.spot - (figure.rowSize - 1) / 2 + figure.nudge) * rank,
			z: columnDepth(figure.spot, figure.forward),
		};
	}

	/** Keeps a few built mercs off stage for the next poll, frees the rest. */
	function keepSpare(list: Built[]) {
		for (const built of list) {
			endTaunt(built);
			built.holder.removeFromParent();
		}
		spare = list;
		while (spare.length > 10) {
			spare.shift()?.release();
		}
	}

	async function setFigures(
		figures: readonly StageFigure[],
		next: StageLayout
	): Promise<readonly number[]> {
		token += 1;
		const mine = token;
		// A merc already built in the same class and the same loadout is
		// reused, so a member joining does not rebuild the whole lineup.
		const pool = [...live, ...spare];
		const claimed = new Set<Built>();
		const fresh: Built[] = [];
		const answers = await Promise.all(
			figures.map((figure) => {
				const wanted = figureKey(figure);
				const reuse = pool.find(
					(built) => built.key === wanted && !claimed.has(built)
				);
				if (reuse) {
					claimed.add(reuse);
					return reuse;
				}
				return buildMerc(kit, figure).then((built) => {
					if (built) {
						fresh.push(built);
					}
					return built;
				});
			})
		);
		if (disposed) {
			for (const built of fresh) {
				built.release();
			}
			return [];
		}
		if (mine !== token) {
			// Overtaken by a newer call: keep what was built for it.
			spare = [...spare, ...fresh];
			while (spare.length > 10) {
				spare.shift()?.release();
			}
			return [];
		}
		const shown = new Set(answers.filter((built): built is Built => !!built));
		// From the lists as they are now: a call overtaken meanwhile may have
		// added to the spares.
		keepSpare(
			[...new Set([...live, ...spare])].filter((built) => !shown.has(built))
		);
		shadows.clear();
		layout = { ...next, perRow: Math.max(1, next.perRow) };
		const drawn: number[] = [];
		live = [];
		columns = new Map();
		figures.forEach((figure, index) => {
			const built = answers[index];
			if (!built) {
				return;
			}
			place(built, figure);
			live.push(built);
			columns.set(figure.column, built);
			drawn.push(figure.column);
		});
		frame();
		draw();
		updateLoop();
		return drawn;
	}

	return {
		dispose() {
			disposed = true;
			token += 1;
			renderer.setAnimationLoop(null);
			if (queued) {
				cancelAnimationFrame(queued);
			}
			for (const built of live) {
				endTaunt(built);
			}
			headListener = null;
			resizeObserver.disconnect();
			intersection.disconnect();
			document.removeEventListener("visibilitychange", onVisibility);
			for (const built of [...live, ...spare]) {
				built.release();
			}
			live = [];
			spare = [];
			shadows.clear();
			blobGeometry.dispose();
			blobMaterial.dispose();
			blob.dispose();
			room.dispose();
			// The clones share these, so one pass over each loaded model frees
			// all of them, also a model that lands after the unmount.
			const release = (root: Three.Object3D) =>
				root.traverse((child) => {
					const mesh = child as Three.Mesh;
					if (!mesh.isMesh) {
						return;
					}
					mesh.geometry.dispose();
					for (const material of materialsOf(mesh)) {
						disposeMaterial(THREE, material);
					}
				});
			for (const pending of models.values()) {
				pending.then((gltf) => gltf && release(gltf.scene));
			}
			renderer.dispose();
			// Give the context back now rather than at garbage collection, but
			// only once the canvas is gone: a remount (React's strict mode) may
			// already draw on the same canvas and the same context.
			if (!canvas.isConnected) {
				renderer.forceContextLoss();
			}
		},
		onHeads(listener) {
			headListener = listener;
			if (listener && !disposed) {
				requestDraw();
			}
		},
		playTaunt,
		setFigures,
	};
}
