// The light and the camera every showcase model (#263) is seen with, the
// live one and its still alike (tools/badge-models draws the stills with
// this), so the still under a live model is its first frame. The files are
// made for three.js's RoomEnvironment as the light on the metal, plus one
// soft key light from the top left; without the room the metal is black.

import type * as Three from "three";

import { sceneReflection } from "@/lib/room-reflection";
import type { StageKit } from "@/lib/tf-stage/kit";

/** How a model stands: turned a little to its right and tipped back, so the
 * rim and the crystals catch the light. */
export const MODEL_POSE = { tilt: 0.12, turn: -0.38 } as const;
const FOV = 24;
/** Room round the model, so a turn never touches the edge. */
const MARGIN = 1.06;

export interface ModelStage {
	camera: Three.PerspectiveCamera;
	end: () => void;
	/** Turns the model by `yaw` (radians) from its pose. */
	pose: (yaw: number) => void;
	scene: Three.Scene;
}

/** Puts a loaded model on a square stage with its light, framed so that it
 * fits at every turn. The reflection is made without holding the page up
 * (lib/room-reflection.ts). */
export async function modelStage(
	kit: StageKit,
	renderer: Three.WebGLRenderer,
	model: Three.Object3D
): Promise<ModelStage> {
	const { RoomEnvironment, THREE } = kit;
	renderer.outputColorSpace = THREE.SRGBColorSpace;
	renderer.toneMapping = THREE.NeutralToneMapping;
	renderer.toneMappingExposure = 1;

	const scene = new THREE.Scene();
	const room = new RoomEnvironment();
	const environment = await sceneReflection(THREE, renderer, room, 0.04);
	room.dispose();
	scene.environment = environment;
	const key = new THREE.DirectionalLight(0xff_ff_ff, 1.4);
	key.position.set(-3, 4, 5);
	scene.add(key);

	// Centre the model on its box (a medal's ribbon reaches far above its
	// disc), then frame the room it needs to turn round its upright axis.
	const box = new THREE.Box3().setFromObject(model);
	const centre = box.getCenter(new THREE.Vector3());
	model.position.sub(centre);
	const holder = new THREE.Group();
	holder.add(model);
	scene.add(holder);
	const half = box.getSize(new THREE.Vector3()).multiplyScalar(0.5);
	const across = Math.hypot(half.x, half.z) * MARGIN;
	const tall = half.y * MARGIN;
	const reach = Math.tan(THREE.MathUtils.degToRad(FOV / 2));
	const distance = Math.max(across, tall) / reach + across;
	const camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, distance * 4);
	camera.position.set(0, 0, distance);

	function pose(yaw: number) {
		holder.rotation.set(MODEL_POSE.tilt, MODEL_POSE.turn + yaw, 0);
	}
	pose(0);
	return {
		camera,
		end() {
			environment.dispose();
		},
		pose,
		scene,
	};
}

/** Loads a model file with the decoder the files need. */
export async function loadModel(
	kit: StageKit,
	url: string,
	wrap: (loader: InstanceType<StageKit["GLTFLoader"]>) => {
		loadAsync: (url: string) => Promise<{ scene: Three.Group }>;
	} = (loader) => loader
): Promise<Three.Group> {
	const loader = new kit.GLTFLoader();
	loader.setMeshoptDecoder(kit.MeshoptDecoder);
	const gltf = await wrap(loader).loadAsync(url);
	return gltf.scene;
}
