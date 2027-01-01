// The loadout card's three.js scene: one model on a turntable, lit like TF2's
// loadout (merc-stage-look), dressed and posed by titan.tf's stage when given
// a loadout (lib/tf-stage-renown/merc) or a robot's popfile loadout
// (lib/tf-stage-renown/robot), scanning when it is a robot (merc-stage-scan),
// turned by drag and click (merc-stage-turn), and on the loadout also zoomed
// and panned (merc-stage-view). It draws only while it is on
// screen, 30 pictures a second, and every frame while a hand moves him.
// Its model files download with a few tries (lib/model-files); one
// that never comes fails the stage with a ModelLoadError, so MercStage can
// offer to load it again.

import type {
	MvmRobotPreview,
	TfClassId,
	TfClassLoadout,
} from "@renown/game-data";
import type * as Three from "three";
import type { GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";

import { fitCanvas } from "@/lib/fit-canvas";
import { modelFiles } from "@/lib/model-files";
import { stageLoop } from "@/lib/stage-loop";
import { stagePace } from "@/lib/stage-pace";
import { warmUp } from "@/lib/stage-warm-up";
import { showWornBodygroups } from "@/lib/tf-stage/bodygroups";
import { CLASS_YAW, STAGE_YAW } from "@/lib/tf-stage/classes";
import type { BuiltMerc } from "@/lib/tf-stage/merc-build";
import { createTeamSkins } from "@/lib/tf-stage/team-skins";
import { TF_ASSET_URL } from "@/lib/tf-stage-renown/catalog";
import { buildRenownMerc } from "@/lib/tf-stage-renown/merc";
import { buildRenownRobot } from "@/lib/tf-stage-renown/robot";

import type { HeldPose } from "../squad/held-pose";
import { type BustView, createBustView } from "./merc-stage-bust";
import {
	createMercRenderer,
	freeMeshes,
	idleClip,
	loadMercKit,
} from "./merc-stage-kit";
import { lightStage, shadeModel } from "./merc-stage-look";
import { loadPose } from "./merc-stage-pose";
import { createRobotScan, type RobotScan } from "./merc-stage-scan";
import { createTurnControl } from "./merc-stage-turn";
import { createViewControl, HOME, type View } from "./merc-stage-view";
import { createKillstreakEyes } from "./sheen-eyes";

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
	/** The Catalog pose he stands in, as a public look answers it
	 * (squad/poses.ts); his stand pose without one. */
	poseId?: string;
}

export interface StageOptions {
	/** Head and shoulders of a dressed merc, who only moves with an animated
	 * pose: a profile picture (merc-stage-bust.ts). */
	bust?: boolean;
	/** A loadout to put on the merc, in the stand pose of the weapon he
	 * holds. */
	dressing?: StageDressing;
	/** Fit the model by its turning width too, for a wide robot or the Tank. */
	fitWidth: boolean;
	modelUrl: string;
	/** The stage could not show its model: a ModelLoadError when its file
	 * never downloaded. */
	onFail: (error?: unknown) => void;
	onReady: () => void;
	/** Told which item models went on, once the model is dressed. */
	onWear?: (worn: ReadonlySet<string>) => void;
	reducedMotion: boolean;
	/** A robot's popfile loadout to build it in (robotPreview), on the robot
	 * model of modelUrl. */
	robot?: MvmRobotPreview;
	/** The neutral studio light and plating shine of a robot. */
	robotLight: boolean;
	silhouette: boolean;
	/** Zoom and pan as TF2's preview does (the loadout). */
	zoomable?: boolean;
}

/** Time between two pictures at 30 a second, less the frame's jitter: on a
 * 60 Hz screen the second frame is the one. */
const PICTURE_S = 0.03;

/** Bounds of the model's pose right now, as its stage stands. Skinned meshes
 * cache theirs, so recompute it from the bones each time. */
function posedBox(THREE: typeof Three, model: Three.Object3D): Three.Box3 {
	model.parent?.updateWorldMatrix(true, false);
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
		bust,
		dressing,
		fitWidth,
		modelUrl,
		onFail,
		onReady,
		onWear,
		reducedMotion,
		robot,
		robotLight,
		silhouette,
		zoomable,
	}: StageOptions
): Promise<Stage> {
	const kit = await loadMercKit();
	const { GLTFLoader, MeshoptDecoder, THREE } = kit;

	const renderer = createMercRenderer(THREE, canvas, 1.15);
	// Before the reflection is drawn: a canvas made after it waits for it.
	fitCanvas(renderer);
	const scene = new THREE.Scene();
	const camera = new THREE.PerspectiveCamera(24, 1, 0.1, 200);
	await lightStage(THREE, renderer, scene, robotLight);

	const turntable = new THREE.Group();
	scene.add(turntable);
	const restYaw = (dressing && CLASS_YAW[dressing.classId]) ?? STAGE_YAW;
	// Turned from the start: show() frames the model the way it faces, before
	// the first picture is drawn.
	turntable.rotation.y = restYaw;
	// A Professional Killstreak weapon in his hands lights his eyes.
	const eyes = createKillstreakEyes(
		THREE,
		scene,
		turntable,
		silhouette ? undefined : dressing,
		reducedMotion
	);

	let mixer: Three.AnimationMixer | null = null;
	/** Where the model rests, for the Tank's engine rumble. */
	let restY = 0;
	let height = 0;
	let idleModel: Three.Object3D | null = null;
	let scan: RobotScan | null = null;
	/** The dressed merc, built by titan.tf's stage: he breathes in his stand
	 * pose, or plays his idle when he has no pose to stand in. */
	let built: BuiltMerc | null = null;
	/** The Catalog pose he is held in; he does not breathe under it. */
	let held: HeldPose | null = null;
	const scanPhase = Math.random() * Math.PI * 2;
	let disposed = false;
	/** The model's bounds, once it is in: height, and the widest it gets
	 * while it turns. */
	let framed: { height: number; width: number } | null = null;

	/** Where frame() put the camera, before any zoom or pan. */
	let base: { aimY: number; camY: number; distance: number } | null = null;
	let view: View = HOME;
	/** The camera of a profile picture, in place of that framing. */
	let bustView: BustView | null = null;

	/** The camera at its framing, moved by the view's pan and zoom. */
	function place() {
		if (!base) {
			return;
		}
		const tall = 2 * base.distance * Math.tan((camera.fov * Math.PI) / 360);
		const x = view.panX * tall;
		const y = view.panY * tall;
		camera.position.set(x, base.camY + y, base.distance);
		camera.lookAt(x, base.aimY + y, 0);
		if (camera.zoom !== view.zoom) {
			camera.zoom = view.zoom;
			camera.updateProjectionMatrix();
		}
	}

	// Fit the model by its height, and with fitWidth also by its turning
	// width, so a wide robot or the Tank stays inside a narrow stage.
	function frame() {
		if (!framed || bustView) {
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
			base = { aimY: aim, camY: aim + height * 0.05, distance };
		} else {
			base = { aimY: height * 0.5, camY: height * 0.55, distance };
		}
		place();
	}

	const loader = new GLTFLoader();
	loader.setMeshoptDecoder(MeshoptDecoder);
	// Stops the downloads once the stage goes away: not a failure.
	const downloads = new AbortController();
	const files = modelFiles(loader, downloads.signal);

	/** The page's team skins, for a robot's BLU. */
	const skins = createTeamSkins(kit, TF_ASSET_URL);

	/** The model built by titan.tf's stage: a merc in his loadout, or a
	 * robot in its popfile loadout. Null for a model shown as it is. */
	async function build(gltf: GLTF): Promise<BuiltMerc | null> {
		const load = (url: string) => files.loadAsync(url);
		if (robot) {
			const made = await buildRenownRobot({
				gltf,
				kit,
				load,
				preview: robot,
				reducedMotion,
				skins,
			});
			onWear?.(made.worn);
			return made.merc;
		}
		if (!dressing) {
			return null;
		}
		return buildRenownMerc({
			gltf,
			kit,
			load,
			reducedMotion,
			spec: {
				classId: dressing.classId,
				hold: dressing.hold,
				loadout: dressing.loadout,
				paintless: silhouette,
			},
		});
	}

	/** The built model on a holder of its own; null for a model shown as it
	 * is (the Tank). */
	async function dress(gltf: GLTF): Promise<Three.Object3D | null> {
		const merc = await build(gltf);
		if (!merc) {
			return null;
		}
		if (disposed) {
			merc.release();
			return null;
		}
		built = merc;
		eyes?.attach(merc, gltf);
		if (robot && robotLight) {
			// A robot breathes in its stand pose; the stage adds its slow
			// scan on top, as on its clip.
			scan = createRobotScan(THREE, merc.root, scanPhase);
		}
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
		const [dressed, strike] = await Promise.all([
			dress(gltf),
			loadPose(THREE, files, dressing, gltf.animations, reducedMotion),
		]);
		if (disposed) {
			return;
		}
		const model = dressed ?? gltf.scene;
		if (!dressed) {
			showWornBodygroups(model);
		}
		shadeModel(THREE, model, silhouette, robotLight);
		await warmUp({
			camera,
			renderer,
			roots: [model],
			scene,
			stale: () => disposed,
		});
		if (disposed) {
			// Never on the stage, so its dispose did not reach this one.
			freeMeshes(THREE, model);
			return;
		}
		turntable.add(model);
		idleModel = model;
		const box = dressed ? posedBox(THREE, model) : playIdle(model, gltf);
		// Frame from the posed bounds, feet on the burst.
		const center = box.getCenter(new THREE.Vector3());
		const size = box.getSize(new THREE.Vector3());
		model.position.sub(new THREE.Vector3(center.x, box.min.y, center.z));
		restY = model.position.y;
		height = size.y;
		if (bust && built?.gaze) {
			bustView = createBustView(THREE, camera, built.gaze, {
				floor: 0,
				rest: restYaw,
				still: reducedMotion,
				top: height,
				turntable,
			});
		}
		if (dressed && built && strike) {
			held = strike(built.root);
			// Arms up reach over the head: they stay in the picture.
			height = Math.max(height, posedBox(THREE, model).max.y);
		}
		framed = { height, width: Math.hypot(size.x, size.z) };
		resize();
		updateLoop();
		onReady();
	}

	files
		.loadAsync(modelUrl)
		.then((gltf) => (disposed ? undefined : show(gltf)))
		.catch((error: unknown) => {
			if (!disposed) {
				onFail(error);
			}
		});

	// ---------- Turning ----------
	const viewControl = zoomable
		? createViewControl(canvas, reducedMotion)
		: null;
	const turn = createTurnControl(
		canvas,
		restYaw,
		reducedMotion,
		() => viewControl?.busy() ?? false
	);

	// ---------- Drawing ----------
	/** A new size empties the canvas: that picture does not wait. */
	let resized = false;
	function resize() {
		if (!fitCanvas(renderer)) {
			return;
		}
		const { clientWidth, clientHeight } = canvas;
		resized = true;
		camera.aspect = clientWidth / clientHeight;
		camera.updateProjectionMatrix();
		frame();
		updateLoop();
	}
	const resizeObserver = new ResizeObserver(resize);
	resizeObserver.observe(canvas);

	let visible = true;
	// A drawer that slides in can report "off" and "on" in one call: the last
	// one is how it stands.
	const intersection = new IntersectionObserver((entries) => {
		visible = Boolean(entries.at(-1)?.isIntersecting);
		updateLoop();
	});
	intersection.observe(canvas);

	const clock = new THREE.Clock();
	const pace = stagePace(renderer.getContext());
	/** Seconds since the last picture. */
	let gathered = 0;
	const drawing = stageLoop(() => {
		gathered = Math.min(gathered + clock.getDelta(), 0.1);
		// He breathes slowly: 30 pictures a second do. A hand on him is
		// followed on every frame.
		const byHand = turn.moving() || Boolean(viewControl?.moving());
		const due = byHand || gathered >= PICTURE_S;
		// Not faster than the card can follow.
		if (!(resized || (due && pace.free()))) {
			return false;
		}
		resized = false;
		const delta = gathered;
		gathered = 0;
		turntable.rotation.y = turn.step(delta);
		if (viewControl) {
			view = viewControl.step(delta);
			place();
		}
		if (held) {
			held.step(delta);
		} else if (!bust) {
			built?.animate(delta, clock.elapsedTime);
		}
		bustView?.step(delta);
		if ((mixer || built) && !reducedMotion) {
			mixer?.update(delta);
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
		eyes?.update(delta, camera, renderer);
		renderer.render(scene, camera);
		pace.drawn();
		return !byHand;
	});
	/** Runs while there is a model on screen; from its next frame on, so a
	 * new size does not wait for the next picture. */
	function updateLoop() {
		drawing.stop();
		if (idleModel && visible && !disposed) {
			drawing.start();
		}
	}

	return {
		dispose() {
			disposed = true;
			downloads.abort();
			drawing.stop();
			resizeObserver.disconnect();
			intersection.disconnect();
			turn.dispose();
			viewControl?.dispose();
			held?.stop();
			held = null;
			// What the merc wears is his own; the rest is the loaded model's.
			built?.release();
			built = null;
			eyes?.dispose();
			skins.dispose();
			freeMeshes(THREE, scene);
			scene.environment?.dispose();
			renderer.dispose();
		},
		spin: turn.spin,
	};
}
