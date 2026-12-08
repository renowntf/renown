// The loadout card's three.js scene: one model on a turntable, lit like TF2's
// loadout (merc-stage-look), dressed and posed when given a loadout
// (merc-stage-pose), scanning when it is a robot (merc-stage-scan), turned by
// drag and click (merc-stage-turn). It draws only while it is on screen.

import type { TfClassId, TfClassLoadout } from "@renown/game-data";
import type * as Three from "three";

import {
	createMercRenderer,
	freeMeshes,
	idleClip,
	loadMercKit,
} from "./merc-stage-kit";
import { showBodygroups } from "./merc-bodygroups";
import { putOn } from "./merc-dress";
import { lightStage, shadeModel } from "./merc-stage-look";
import {
	BREATH_SPEED,
	type BreathPart,
	createBreather,
	dressInStance,
} from "./merc-stage-pose";
import { createRobotScan, type RobotScan } from "./merc-stage-scan";
import { createTurnControl } from "./merc-stage-turn";

/** Where the camera rests: a three-quarter view, like the game's loadout. */
const REST_YAW = -0.42;
/** A dressed merc whose stand pose points the gun at the camera turns
 * further, so the weapon reads side-on as in TF2's loadout. */
const DRESSED_YAW: Partial<Record<string, number>> = { heavy: -0.95 };

export type Stage = {
	dispose: () => void;
	spin: () => void;
};

export interface StageOptions {
	/** A loadout to put on the merc, in its stand pose. */
	dressing?: { classId: TfClassId; loadout: TfClassLoadout };
	/** Fit the model by its turning width too, for a wide robot or the Tank. */
	fitWidth: boolean;
	modelUrl: string;
	onFail: () => void;
	onReady: () => void;
	/** Told once the model is dressed whether every item in `wear` went on,
	 * so a page never says the model wears something it does not. */
	onWear?: (worn: boolean) => void;
	reducedMotion: boolean;
	/** The neutral studio light and plating shine of a robot. */
	robotLight: boolean;
	silhouette: boolean;
	/** TF2 item models (such as the season's B.M.O.C.) for a model that
	 * comes with no loadout, a robot: bone-merged onto its own skeleton the
	 * way TF2 does, so they ride its idle. An item that fails is left off. */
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
	const { GLTFLoader, MeshoptDecoder, THREE } = await loadMercKit();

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
	/** A dressed merc's breathing: bones rocked about their own side axis. */
	let breath: BreathPart[] = [];
	const breathe = createBreather(THREE);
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
	/**
	 * Puts the loadout on and the stand pose for its held weapon. False when
	 * the catalog or the poses cannot be had: the merc then plays its idle.
	 */
	async function dress(model: Three.Object3D) {
		if (!dressing) {
			return false;
		}
		try {
			const worn = await dressInStance(
				THREE,
				(url) => loader.loadAsync(url),
				model,
				dressing.classId,
				dressing.loadout,
				{ paintless: silhouette }
			);
			breath = worn?.breath ?? [];
			return worn?.posed ?? false;
		} catch {
			return false;
		}
	}

	/** Puts the worn items on a model with no loadout, before its idle
	 * starts, so they bind to its reference pose. */
	async function wearItems(model: Three.Object3D) {
		if (dressing || !wear?.length) {
			return;
		}
		const dressed = await putOn(
			THREE,
			(url) => loader.loadAsync(url),
			model,
			{ groups: {}, parts: wear.map((path) => ({ key: path, model: path })) },
			silhouette
		);
		onWear?.(dressed.on === wear.length);
	}

	loader.load(
		modelUrl,
		async (gltf) => {
			if (disposed) {
				return;
			}
			const model = gltf.scene;
			showBodygroups(model);
			const dressed = await dress(model);
			await wearItems(model);
			if (disposed) {
				return;
			}
			shadeModel(THREE, model, silhouette, robotLight);
			turntable.add(model);
			idleModel = model;
			const clip = dressed ? undefined : idleClip(gltf.animations);
			let box: Three.Box3;
			if (clip) {
				mixer = new THREE.AnimationMixer(model);
				const action = mixer.clipAction(clip).play();
				mixer.setTime(0);
				box = posedBox(THREE, model);
				if (robotLight) {
					// A robot plays TF2's own combat stand for its weapon, so
					// both hands stay on the grip. That loop only breathes, so
					// the stage adds a slow scan on top.
					scan = createRobotScan(THREE, model, scanPhase);
				}
				// Start each model somewhere in its loop, so a page of robots
				// does not breathe in step.
				action.time = reducedMotion ? 0 : Math.random() * clip.duration;
				mixer.update(0);
			} else {
				box = posedBox(THREE, model);
			}
			// Frame from the posed bounds, feet on the burst.
			const center = box.getCenter(new THREE.Vector3());
			const size = box.getSize(new THREE.Vector3());
			model.position.sub(new THREE.Vector3(center.x, box.min.y, center.z));
			restY = model.position.y;
			height = size.y;
			framed = { height, width: Math.hypot(size.x, size.z) };
			resize();
			onReady();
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
		(dressing && DRESSED_YAW[dressing.classId]) ?? REST_YAW,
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
		if (breath.length > 0 && !reducedMotion) {
			breathe(breath, Math.sin(clock.elapsedTime * BREATH_SPEED + scanPhase));
		}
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
			freeMeshes(THREE, scene);
			scene.environment?.dispose();
			renderer.dispose();
		},
		spin: turn.spin,
	};
}
