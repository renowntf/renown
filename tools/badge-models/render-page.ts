// The page render.ts draws with: one showcase model at a time, on the
// site's own stage.

import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";

import {
	loadModel,
	modelStage,
} from "../../apps/web/src/components/badge-3d/badge-model-stage";
import type { StageKit } from "../../apps/web/src/lib/tf-stage/kit";

/** Drawn this much larger and halved down, for clean edges. */
const OVER = 4;

const kit = {
	GLTFLoader,
	MeshoptDecoder,
	RoomEnvironment,
	THREE,
} as unknown as StageKit;
const renderer = new THREE.WebGLRenderer({
	alpha: true,
	antialias: true,
	preserveDrawingBuffer: true,
});
renderer.setClearColor(0, 0);

function letGo(model: THREE.Object3D) {
	model.traverse((node) => {
		const mesh = node as THREE.Mesh;
		if (mesh.isMesh) {
			mesh.geometry.dispose();
			for (const material of [mesh.material].flat()) {
				material.dispose();
			}
		}
	});
}

async function still(name: string, size: number): Promise<string> {
	const model = await loadModel(kit, `/models/${name}.glb`);
	const stage = await modelStage(kit, renderer, model);
	renderer.setSize(size * OVER, size * OVER, false);
	renderer.render(stage.scene, stage.camera);
	stage.end();
	letGo(model);
	let from: HTMLCanvasElement = renderer.domElement;
	for (let side = (size * OVER) / 2; side >= size; side /= 2) {
		const next = document.createElement("canvas");
		next.width = side;
		next.height = side;
		const ctx = next.getContext("2d") as CanvasRenderingContext2D;
		ctx.imageSmoothingQuality = "high";
		ctx.drawImage(from, 0, 0, side, side);
		from = next;
	}
	return from.toDataURL("image/webp", 0.9);
}

Object.assign(window, { still });
