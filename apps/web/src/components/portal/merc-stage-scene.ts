// The loadout card's three.js scene: one model on a turntable, lit like TF2's
// loadout (merc-stage-look), dressed and posed by titan.tf's stage when given
// a loadout (lib/tf-stage-renown/merc), scanning when it is a robot
// (merc-stage-scan), turned by drag and click (merc-stage-turn). It draws only
// while it is on screen.

import type { TfClassId, TfClassLoadout } from "@renown/game-data";
import type * as Three from "three";
import type { GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";

import { showWornBodygroups } from "@/lib/tf-stage/bodygroups";
import { CLASS_YAW, STAGE_YAW } from "@/lib/tf-stage/classes";
import type { BuiltMerc } from "@/lib/tf-stage/merc-build";
import { buildRenownMerc } from "@/lib/tf-stage-renown/merc";

import {
	createMercRenderer,
	freeMeshes,
	idleClip,
	loadMercKit,
} from "./merc-stage-kit";
import { lightStage, shadeModel } from "./merc-stage-look";
import { createRobotScan, type RobotScan } from "./merc-stage-scan";
import { createTurnControl } from "./merc-stage-turn";
import { wearOnRobot } from "./robot-wear";

export type Stage = {
	dispose: () => void;
	spin: () => void;
};

/** A loadout to dress the merc in. */
export interface StageDressing {
	classId: TfClassId;
	/** The loadout slot whose weapon he holds; the stage's pick if not set. */
	hold?: string;
	loadout: TfClassLoadout;
}

export interface StageOptions {
	/** A loadout to put on the merc, in the stand pose of the weapon he
	 * holds. */
	dressing?: StageDressing;
	/** Fit the model by its turning width too, for a wide robot or the Tank. */
	fitWidth: boolean;
	modelUrl: string;
	onFail: () => void;
	onReady: () => void;
	/** Told once the model is in whether every item in `wear` went on, so a
	 * page never says the model wears something it does not. */
	onWear?: (worn: boolean) => void;
	reducedMotion: boolean;
	/** The neutral studio light and plating shine of a robot. */
	robotLight: boolean;
	silhouette: boolean;
	/** TF2 item models (such as the season's B.M.O.C.) for a model that
	 * comes with no loadout, a robot: bone-merged onto its own skeleton the
	 * way TF2 does, so they ride its idle (robot-wear.ts). */
	wear?: readonly string[];
}

/** Bounds of the model's pose right now. Skinned meshes cache theirs, so
 * recompute it from the bones each time. */
function posedBox(THREE: typeof Three, model: Three.Object3D): Three.Box3 {
	model.updateMatrixWorld(true);
	model.traverse((child) => {
		const skinned = child as Three.SkinnedMesh;
		if (skinned.isSkinnedMesh) {
			skinned.computeBoundingBox();
		}
	});
	return new THREE.Box3().setFromObject(model);
}

export async function createStage(
	canvas: HTMLCanvasElement,
	{
		dressing,
		fitWidth,
		modelUrl,
		onFail,
		onReady,
		onWear,
		reducedMotion,
		robotLight,
		silhouette,
		wear,
	}: StageOptions
): Promise<Stage> {
	const kit = await loadMercKit();
	const { GLTFLoader, MeshoptDecoder, THREE } = kit;

	const renderer = createMercRenderer(THREE, canvas, 1.15);
	const scene = new THREE.Scene();
	const camera = new THREE.PerspectiveCamera(24, 1, 0.1, 200);
	await lightStage(THREE, renderer, scene, robotLight);

	const turntable = new THREE.Group();
	scene.add(turntable);

	let mixer: Three.AnimationMixer | null = null;
	/** Where the model rests, for the Tank's engine rumble. */
	let restY = 0;
	let height = 0;
	let idleModel: Three.Object3D | null = null;
	let scan: RobotScan | null = null;
	/** The dressed merc, built by titan.tf's stage: he breathes in his stand
	 * pose, or plays his idle when he has no pose to stand in. */
	let built: BuiltMerc | null = null;
	const scanPhase = Math.random() * Math.PI * 2;
	let disposed = false;
	/** The model's bounds, once it is in: height, and the widest it gets
	 * while it turns. */
	let framed: { height: number; width: number } | null = null;

	// Fit the model by its height, and with fitWidth also by its turning
	// width, so a wide robot or the Tank stays inside a narrow stage.
	function frame() {
		if (!framed) {
			return;
		}
		const { height, width } = framed;
		const half = (camera.fov * Math.PI) / 360;
		let distance = (height * 0.62) / Math.tan(half);
		if (fitWidth) {
			const halfWide = Math.atan(Math.tan(half) * camera.aspect);
			distance = Math.max(
				distance,
				(width * 0.5) / Math.tan(halfWide) + width * 0.3
			);
			// Feet on the plinth: the floor sits near the foot of the view.
			const reach = distance * Math.tan(half);
			const aim = Math.max(height * 0.5, reach * 0.8);
			camera.position.set(0, aim + height * 0.05, distance);
			camera.lookAt(0, aim, 0);
			return;
		}
		camera.position.set(0, height * 0.55, distance);
		camera.lookAt(0, height * 0.5, 0);
	}

	const loader = new GLTFLoader();
	loader.setMeshoptDecoder(MeshoptDecoder);

	/** The merc dressed in the loadout by titan.tf's stage, on a holder of
	 * its own; null for a model shown as it is (a robot, the Tank). */
	async function dress(gltf: GLTF): Promise<Three.Object3D | null> {
		if (!dressing) {
			return null;
		}
		const merc = await buildRenownMerc({
			gltf,
			kit,
			load: (url) => loader.loadAsync(url),
			reducedMotion,
			spec: {
				classId: dressing.classId,
				hold: dressing.hold,
				loadout: dressing.loadout,
				paintless: silhouette,
			},
		});
		if (disposed) {
			merc.release();
			return null;
		}
		built = merc;
		// The framing below moves the holder, never the stage's own placing
		// of his feet.
		return new THREE.Group().add(merc.root);
	}

	/** Plays the model's idle clip: a robot's combat stand, or a merc with
	 * no loadout. Answers the bounds of its first frame. */
	function playIdle(model: Three.Object3D, gltf: GLTF): Three.Box3 {
		const clip = idleClip(gltf.animations);
		if (!clip) {
			return posedBox(THREE, model);
		}
		mixer = new THREE.AnimationMixer(model);
		const action = mixer.clipAction(clip).play();
		mixer.setTime(0);
		const box = posedBox(THREE, model);
		if (robotLight) {
			// A robot plays TF2's own combat stand for its weapon, so both
			// hands stay on the grip. That loop only breathes, so the stage
			// adds a slow scan on top.
			scan = createRobotScan(THREE, model, scanPhase);
		}
		// Start each model somewhere in its loop, so a page of robots does
		// not breathe in step.
		action.time = reducedMotion ? 0 : Math.random() * clip.duration;
		mixer.update(0);
		return box;
	}

	async function show(gltf: GLTF) {
		const dressed = await dress(gltf);
		if (disposed) {
			return;
		}
		const model = dressed ?? gltf.scene;
		if (!dressed) {
			showWornBodygroups(model);
			// Worn items go on before the idle starts and before shading, so
			// they bind to the reference pose and are shaded as cloth.
			if (wear?.length) {
				const on = await wearOnRobot(
					THREE,
					(url) => loader.loadAsync(url),
					model,
					wear
				);
				if (disposed) {
					return;
				}
				onWear?.(on === wear.length);
			}
		}
		shadeModel(THREE, model, silhouette, robotLight);
		turntable.add(model);
		idleModel = model;
		const box = dressed ? posedBox(THREE, model) : playIdle(model, gltf);
		// Frame from the posed bounds, feet on the burst.
		const center = box.getCenter(new THREE.Vector3());
		const size = box.getSize(new THREE.Vector3());
		model.position.sub(new THREE.Vector3(center.x, box.min.y, center.z));
		restY = model.position.y;
		height = size.y;
		framed = { height, width: Math.hypot(size.x, size.z) };
		resize();
		onReady();
	}

	loader.load(
		modelUrl,
		(gltf) => {
			if (disposed) {
				return;
			}
			show(gltf).catch(() => {
				if (!disposed) {
					onFail();
				}
			});
		},
		undefined,
		() => {
			if (!disposed) {
				onFail();
			}
		}
	);

	// ---------- Turning ----------
	const turn = createTurnControl(
		canvas,
		dressing ? (CLASS_YAW[dressing.classId] ?? STAGE_YAW) : STAGE_YAW,
		reducedMotion
	);

	// ---------- Drawing ----------
	function resize() {
		const { clientWidth, clientHeight } = canvas;
		if (!(clientWidth && clientHeight)) {
			return;
		}
		renderer.setSize(clientWidth, clientHeight, false);
		camera.aspect = clientWidth / clientHeight;
		camera.updateProjectionMatrix();
		frame();
	}
	const resizeObserver = new ResizeObserver(resize);
	resizeObserver.observe(canvas);

	let visible = true;
	const intersection = new IntersectionObserver(([entry]) => {
		visible = Boolean(entry?.isIntersecting);
	});
	intersection.observe(canvas);

	const clock = new THREE.Clock();
	renderer.setAnimationLoop(() => {
		const delta = Math.min(clock.getDelta(), 0.1);
		if (!visible || document.hidden) {
			return;
		}
		turntable.rotation.y = turn.step(delta);
		built?.animate(delta, clock.elapsedTime);
		if (mixer && !reducedMotion) {
			mixer.update(delta);
			scan?.update(clock.elapsedTime);
		} else if (idleModel && robotLight && !reducedMotion) {
			// No clip (the Tank): its engine idles, a fast shudder on a slow
			// rock, so it never sits dead still on the plinth.
			const now = clock.elapsedTime;
			idleModel.position.y =
				restY +
				height * (0.0035 * Math.sin(now * 41) + 0.002 * Math.sin(now * 2.3));
			idleModel.rotation.z = 0.004 * Math.sin(now * 1.7);
		}
		renderer.render(scene, camera);
	});

	return {
		dispose() {
			disposed = true;
			renderer.setAnimationLoop(null);
			resizeObserver.disconnect();
			intersection.disconnect();
			turn.dispose();
			// What the merc wears is his own; the rest is the loaded model's.
			built?.release();
			built = null;
			freeMeshes(THREE, scene);
			scene.environment?.dispose();
			renderer.dispose();
		},
		spin: turn.spin,
	};
}
