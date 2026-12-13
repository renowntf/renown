// The page tools of apps/web/scripts/map-overview.ts runs in headless
// Chrome: for each map it is given, it loads the map's 3D version (the one
// the lobby shows, tools/map3d), lights every surface with the light the
// map compiler baked (map-scene-dress.ts, as in the lobby), and draws it
// from straight above with no perspective, over exactly the patch of the
// map that its radar picture covers (live-radar-maps.generated.ts), so a
// game position lands on the same spot of both pictures. Over the floors a
// merc gets to, everything higher than CUT_ABOVE over the floor (roofs,
// ceilings, the tops of walls) is cut away, and where a wall is cut its
// inside is drawn flat dark, as a cutaway drawing does. A second pass
// (finish.ts) then makes a map of it: the play space lit and outlined, its
// surroundings a dim hint. The picture goes back to the tool as WebP.

import * as THREE from "three";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";

import {
	dress,
	inSkybox,
	loadPropLight,
} from "../../src/components/lobby/map-scene-dress";
import { GAME_RANGE, meter } from "../../src/components/lobby/map-scene-meter";
import { finish, type Walked } from "./finish";

/** Scene units per HU when the file does not say (tools/map3d/world.py). */
const DEFAULT_SCALE = 1 / 50;
/** How high over a floor things are kept, in HU: a merc is 83 tall, a
 * door 128. */
const CUT_ABOVE = 144;
/** How much of the baked light's contrast is taken out, 0 to 1: the game's
 * light is for standing in, and from above its shadows (most of them cast
 * by what was cut away) break the floor into patches. */
const SOFT = 0.45;
/** The inside of a cut wall, and the underside of what has no top: the
 * ink of the second pass (finish.ts). */
const CAP = new THREE.Color(0x1a_15_12);

/** What a material needs to cut itself away above the floors. */
interface Cut {
	cutAbove: { value: number };
	cutCap: { value: THREE.Color };
	cutFloors: { value: THREE.DataTexture };
	/** HU x of the left edge, y of the top, width, height. */
	cutGrid: { value: THREE.Vector4 };
	cutScale: { value: number };
}

/** Makes a material drop what stands over CUT_ABOVE above the floor under
 * it, and (`cap`) draw its back as the cut colour. A map's own surfaces
 * are one sided in the game, so a back seen from above is the inside of a
 * wall or the underside of a roof; props and see-through surfaces keep
 * both sides. tools/map3d keeps Source's winding, which three.js reads as
 * the back, so the side three.js calls front is the hidden one. */
function cutAway(material: THREE.Material, cut: Cut, cap: boolean): void {
	const before = material.onBeforeCompile;
	const key = material.customProgramCacheKey();
	material.onBeforeCompile = (shader, renderer) => {
		before.call(material, shader, renderer);
		Object.assign(shader.uniforms, cut);
		shader.vertexShader = shader.vertexShader
			.replace(
				"#include <common>",
				"#include <common>\nvarying vec3 vCutWorld;"
			)
			.replace(
				"#include <project_vertex>",
				`#include <project_vertex>
	vec4 cutAt = vec4( transformed, 1.0 );
	#ifdef USE_BATCHING
	cutAt = batchingMatrix * cutAt;
	#endif
	#ifdef USE_INSTANCING
	cutAt = instanceMatrix * cutAt;
	#endif
	vCutWorld = ( modelMatrix * cutAt ).xyz;`
			);
		shader.fragmentShader = shader.fragmentShader
			.replace(
				"#include <common>",
				`#include <common>
varying vec3 vCutWorld;
uniform sampler2D cutFloors;
uniform vec4 cutGrid;
uniform float cutScale;
uniform float cutAbove;
uniform vec3 cutCap;`
			)
			.replace(
				"#include <clipping_planes_fragment>",
				`#include <clipping_planes_fragment>
	vec3 cutHu = vec3( vCutWorld.x, - vCutWorld.z, vCutWorld.y ) / cutScale;
	vec2 cutUv = vec2( cutHu.x - cutGrid.x, cutGrid.y - cutHu.y ) / cutGrid.zw;
	if ( all( greaterThanEqual( cutUv, vec2( 0.0 ) ) ) && all( lessThan( cutUv, vec2( 1.0 ) ) ) && cutHu.z > texture2D( cutFloors, cutUv ).r + cutAbove ) discard;`
			);
		// The baked light, pressed towards an even one.
		const lit = shader.fragmentShader.replace(
			"#include <aomap_fragment>",
			`#ifdef USE_LIGHTMAP
	float cutLight = dot( reflectedLight.indirectDiffuse, vec3( 0.299, 0.587, 0.114 ) );
	reflectedLight.indirectDiffuse *= pow( max( cutLight, 0.04 ) * 2.0, - ${SOFT.toFixed(2)} );
	#endif
	#include <aomap_fragment>`
		);
		if (lit === shader.fragmentShader) {
			throw new Error("the basic shader no longer has its light step");
		}
		shader.fragmentShader = lit;
		if (cap) {
			shader.fragmentShader = shader.fragmentShader.replace(
				"#include <opaque_fragment>",
				`#include <opaque_fragment>
	if ( gl_FrontFacing ) gl_FragColor = vec4( cutCap, 1.0 );`
			);
		}
	};
	material.customProgramCacheKey = () => `${key}:cut:${cap}`;
	material.needsUpdate = true;
}

/** The floors under the map's radar patch, and the cells of it a merc
 * gets to (map-overview.ts floorsOf). */
async function floorsOf(
	map: string,
	scale: number
): Promise<{ cut: Cut; walked: Walked }> {
	const response = await fetch(`/floors/${map}`);
	if (!response.ok) {
		throw new Error(`no floors for ${map}: ${response.status}`);
	}
	const [cell = 1, columns = 1, rows = 1, x0 = 0, y0 = 0] = (
		response.headers.get("x-grid") ?? ""
	)
		.split(",")
		.map(Number);
	const cells = new Float32Array(await response.arrayBuffer());
	const texture = new THREE.DataTexture(
		cells.slice(0, columns * rows),
		columns,
		rows,
		THREE.RedFormat,
		THREE.FloatType
	);
	texture.magFilter = THREE.NearestFilter;
	texture.minFilter = THREE.NearestFilter;
	texture.needsUpdate = true;
	return {
		cut: {
			cutAbove: { value: CUT_ABOVE },
			cutCap: { value: CAP },
			cutFloors: { value: texture },
			cutGrid: {
				value: new THREE.Vector4(x0, y0, columns * cell, rows * cell),
			},
			cutScale: { value: scale },
		},
		walked: { columns, rows, walked: cells.slice(columns * rows) },
	};
}

interface Job {
	cell: number;
	height: number;
	map: string;
	/** Output pixels per HU. */
	pixelsPerHu: number;
	width: number;
	x0: number;
	y0: number;
}

interface SceneInfo {
	light?: { exposure?: [number, number]; range?: number };
	scale?: number;
}

const canvas = document.createElement("canvas");
document.body.append(canvas);
const renderer = new THREE.WebGLRenderer({
	alpha: true,
	antialias: true,
	canvas,
	preserveDrawingBuffer: true,
});
renderer.setPixelRatio(1);
renderer.outputColorSpace = THREE.SRGBColorSpace;
// As the game shows it, like the lobby (map-scene.ts).
renderer.toneMapping = THREE.LinearToneMapping;
renderer.setClearColor(0x000000, 0);

async function draw(job: Job): Promise<Blob> {
	const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
	const [gltf, light, propLight] = await Promise.all([
		loader.loadAsync(`/3d/${job.map}.glb`),
		new THREE.TextureLoader().loadAsync(`/3d/${job.map}-light.webp`),
		loadPropLight(`/3d/${job.map}-props.bin`),
	]);
	light.colorSpace = THREE.SRGBColorSpace;
	light.flipY = false;
	light.channel = 1;
	light.needsUpdate = true;

	const root = gltf.scene;
	const info = (root.userData ?? {}) as SceneInfo;
	const sky: THREE.Object3D[] = [];
	dress(THREE, root, light, propLight, info.light?.range ?? 2, sky);
	// From above only the map itself: no sky, no 3D skybox, no glow sprites.
	root.traverse((child) => {
		const mesh = child as THREE.Mesh;
		if (!mesh.isMesh) {
			return;
		}
		const extras = (mesh.material as THREE.Material).userData ?? {};
		if (extras.sky || extras.sky3d || extras.additive || inSkybox(mesh)) {
			mesh.visible = false;
		}
	});
	for (const piece of sky) {
		piece.visible = false;
	}
	// The scene is (x, z, -y) of the map times its scale (map3d world.py).
	const scale = Number(info.scale) || DEFAULT_SCALE;
	const { cut, walked } = await floorsOf(job.map, scale);
	const cutting = new Set<THREE.Material>();
	root.traverse((child) => {
		const mesh = child as THREE.Mesh;
		if (mesh.isMesh && mesh.visible) {
			for (const material of [mesh.material].flat()) {
				cutting.add(material);
			}
		}
	});
	for (const material of cutting) {
		const basic = material as THREE.MeshBasicMaterial;
		cutAway(
			material,
			cut,
			Boolean(basic.lightMap) && !basic.transparent && !(basic.alphaTest > 0)
		);
	}
	const scene = new THREE.Scene();
	scene.add(root);
	scene.updateMatrixWorld(true);

	const wideHu = job.width * job.cell;
	const tallHu = job.height * job.cell;
	const box = new THREE.Box3().setFromObject(
		root.getObjectByName("world") ?? root
	);
	const camera = new THREE.OrthographicCamera(
		(-wideHu / 2) * scale,
		(wideHu / 2) * scale,
		(tallHu / 2) * scale,
		(-tallHu / 2) * scale,
		0.1,
		box.max.y - box.min.y + 20
	);
	// Straight down, with the map's +y at the top of the picture.
	camera.up.set(0, 0, -1);
	camera.position.set(
		(job.x0 + wideHu / 2) * scale,
		box.max.y + 10,
		-(job.y0 - tallHu / 2) * scale
	);
	camera.lookAt(camera.position.x, box.min.y, camera.position.z);
	camera.updateProjectionMatrix();

	const width = Math.round(wideHu * job.pixelsPerHu);
	const height = Math.round(tallHu * job.pixelsPerHu);
	renderer.setSize(width, height, false);
	renderer.toneMappingExposure = meter(
		THREE,
		renderer,
		scene,
		camera,
		[],
		[
			info.light?.exposure?.[0] ?? GAME_RANGE[0],
			info.light?.exposure?.[1] ?? GAME_RANGE[1],
		]
	);
	renderer.setRenderTarget(null);
	renderer.clear();
	renderer.render(scene, camera);
	finish(renderer, walked, job.cell);

	const blob = await new Promise<Blob | null>((done) =>
		canvas.toBlob(done, "image/webp", 0.88)
	);
	root.traverse((child) => {
		const mesh = child as THREE.Mesh;
		if (mesh.isMesh) {
			mesh.geometry.dispose();
			const materials = Array.isArray(mesh.material)
				? mesh.material
				: [mesh.material];
			for (const material of materials) {
				for (const value of Object.values(material)) {
					if ((value as THREE.Texture | null)?.isTexture) {
						(value as THREE.Texture).dispose();
					}
				}
				material.dispose();
			}
		}
	});
	light.dispose();
	cut.cutFloors.value.dispose();
	if (!blob) {
		throw new Error("the canvas gave no picture");
	}
	return blob;
}

async function run(): Promise<void> {
	const jobs = (await (await fetch("/jobs")).json()) as Job[];
	for (const job of jobs) {
		try {
			const blob = await draw(job);
			await fetch(`/out/${job.map}`, { body: blob, method: "POST" });
		} catch (error) {
			await fetch(`/fail/${job.map}`, {
				body: String((error as Error)?.stack ?? error),
				method: "POST",
			});
		}
	}
	await fetch("/done", { method: "POST" });
}

run();
