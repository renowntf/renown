// The page tools of apps/web/scripts/map-overview.ts runs in headless
// Chrome: for each map it is given, it loads the map's 3D version (the one
// the lobby shows, tools/map3d) and draws it from straight above with no
// perspective, over exactly the patch of the map that its radar picture
// covers (live-radar-maps.generated.ts), so a game position lands on the
// same spot of both pictures.
//
// The light the map compiler baked is left out. It is made for standing
// in: from above it breaks a floor into patches, and most of its shadows
// are cast by roofs that are cut away here. Every surface shows its own
// texture instead, under one sun from the top left, by how it faces it.
//
// Over the floors a merc gets to, everything higher than CUT_ABOVE over
// the floor (roofs, ceilings, the tops of walls) is cut away, and where a
// wall is cut its inside is drawn flat dark, as a floor plan does. The
// map is drawn a second time as heights, and a last pass (finish.ts) casts
// the sun's shadows from them and makes a map of it. The picture goes back
// to the tool as WebP.

import * as THREE from "three";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";

import { dress, inSkybox } from "../../src/components/lobby/map-scene-dress";
import { finish, SUN, type Walked } from "./finish";

/** Scene units per HU when the file does not say (tools/map3d/world.py). */
const DEFAULT_SCALE = 1 / 50;
/** How high over a floor things are kept, in HU: a merc is 83 tall, a
 * door 128. */
const CUT_ABOVE = 144;
/** The light range that shows a prop with no baked light as its texture
 * (map-scene-dress.ts: EVEN_LIGHT). */
const EVEN_RANGE = 4;
/** The light on a surface that faces away from the sun, and what one
 * that faces it gets on top. Flat ground comes out near 1. */
const SKY_LIGHT = 0.6;
const SUN_LIGHT = 0.46;
/** The inside of a cut wall, and the underside of what has no top
 * (finish.ts fills holes with the same). */
const CAP = new THREE.Color(0x3a_33_2e);

/** What a material needs to cut itself away above the floors. */
interface Cut {
	cutAbove: { value: number };
	cutCap: { value: THREE.Color };
	cutFloors: { value: THREE.DataTexture };
	/** HU x of the left edge, y of the top, width, height. */
	cutGrid: { value: THREE.Vector4 };
	/** The lowest height drawn, in HU, and how far up the heights go. */
	cutLow: { value: number };
	/** Where the cut applies, 1 or 0 for each cell; read between cells, so
	 * its edge runs smooth where the floors' grid is in steps. */
	cutMask: { value: THREE.DataTexture };
	/** 1 while the heights are drawn, 0 for the picture. */
	cutPass: { value: number };
	cutScale: { value: number };
	cutSpan: { value: number };
	/** The way to the sun, in the scene. */
	cutSun: { value: THREE.Vector3 };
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
uniform sampler2D cutMask;
uniform vec4 cutGrid;
uniform float cutScale;
uniform float cutAbove;
uniform vec3 cutCap;
uniform vec3 cutSun;
uniform float cutPass;
uniform float cutLow;
uniform float cutSpan;`
			)
			.replace(
				"#include <clipping_planes_fragment>",
				`#include <clipping_planes_fragment>
	vec3 cutHu = vec3( vCutWorld.x, - vCutWorld.z, vCutWorld.y ) / cutScale;
	vec2 cutUv = vec2( cutHu.x - cutGrid.x, cutGrid.y - cutHu.y ) / cutGrid.zw;
	float cutTop = 2e9;
	if ( all( greaterThanEqual( cutUv, vec2( 0.0 ) ) ) && all( lessThan( cutUv, vec2( 1.0 ) ) ) && texture2D( cutMask, cutUv ).r > 0.5 ) cutTop = texture2D( cutFloors, cutUv ).r + cutAbove;
	if ( cutHu.z > cutTop ) discard;
	float cutHeight = cutHu.z;
	// How the surface faces the sun; seen from above, its up side shows.
	vec3 cutFace = cross( dFdx( vCutWorld ), dFdy( vCutWorld ) );
	float cutLong = length( cutFace );
	cutFace = cutLong > 0.0 ? cutFace / cutLong : vec3( 0.0, 1.0, 0.0 );
	if ( cutFace.y < 0.0 ) cutFace = - cutFace;
	float cutShade = ${SKY_LIGHT.toFixed(2)} + ${SUN_LIGHT.toFixed(2)} * max( dot( cutFace, cutSun ), 0.0 );`
			);
		const lit = shader.fragmentShader.replace(
			"#include <aomap_fragment>",
			`reflectedLight.indirectDiffuse *= cutShade;
	#include <aomap_fragment>`
		);
		if (lit === shader.fragmentShader) {
			throw new Error("the basic shader no longer has its light step");
		}
		shader.fragmentShader = lit;
		if (cap) {
			// A cut wall is as high as the cut, whatever lies inside it.
			shader.fragmentShader = shader.fragmentShader.replace(
				"#include <opaque_fragment>",
				`#include <opaque_fragment>
	if ( gl_FrontFacing ) {
		gl_FragColor = vec4( cutCap, 1.0 );
		if ( cutTop < 1e8 ) cutHeight = cutTop;
	}`
			);
		}
		// The second drawing: the height, in two bytes (finish.ts heightAt).
		const high = shader.fragmentShader.replace(
			"#include <dithering_fragment>",
			`#include <dithering_fragment>
	if ( cutPass > 0.5 ) {
		float cutPart = clamp( ( cutHeight - cutLow ) / cutSpan, 0.0, 1.0 ) * 255.0;
		gl_FragColor = vec4( floor( cutPart ) / 255.0, fract( cutPart ), 0.0, 1.0 );
	}`
		);
		if (high === shader.fragmentShader) {
			throw new Error("the basic shader no longer has its last step");
		}
		shader.fragmentShader = high;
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
	const count = columns * rows;
	const texture = new THREE.DataTexture(
		cells.slice(0, count),
		columns,
		rows,
		THREE.RedFormat,
		THREE.FloatType
	);
	texture.magFilter = THREE.NearestFilter;
	texture.minFilter = THREE.NearestFilter;
	texture.needsUpdate = true;
	const mask = new THREE.DataTexture(
		Uint8Array.from(cells.subarray(count * 2, count * 3), (open) => open * 255),
		columns,
		rows,
		THREE.RedFormat,
		THREE.UnsignedByteType
	);
	mask.magFilter = THREE.LinearFilter;
	mask.minFilter = THREE.LinearFilter;
	mask.needsUpdate = true;
	return {
		cut: {
			cutAbove: { value: CUT_ABOVE },
			cutCap: { value: CAP },
			cutFloors: { value: texture },
			cutGrid: {
				value: new THREE.Vector4(x0, y0, columns * cell, rows * cell),
			},
			cutLow: { value: 0 },
			cutMask: { value: mask },
			cutPass: { value: 0 },
			cutScale: { value: scale },
			cutSpan: { value: 1 },
			// The scene is (x, z, -y) of the map.
			cutSun: { value: new THREE.Vector3(SUN[0], SUN[2], -SUN[1]) },
		},
		walked: { columns, rows, walked: cells.slice(count, count * 2) },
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
renderer.toneMapping = THREE.NoToneMapping;
renderer.setClearColor(0x000000, 0);

async function draw(job: Job): Promise<Blob> {
	const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
	const gltf = await loader.loadAsync(`/3d/${job.map}.glb`);
	const root = gltf.scene;
	const info = (root.userData ?? {}) as SceneInfo;
	const sky: THREE.Object3D[] = [];
	// As the lobby dresses it, with no baked light: the light map is taken
	// off again below, and the props get an even light.
	const unlit = new THREE.Texture();
	dress(THREE, root, unlit, null, EVEN_RANGE, sky);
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
	// What the heights leave out: glass, decals, smoke.
	const sheer: THREE.Mesh[] = [];
	root.traverse((child) => {
		const mesh = child as THREE.Mesh;
		if (mesh.isMesh && mesh.visible) {
			const materials = [mesh.material].flat();
			for (const material of materials) {
				cutting.add(material);
			}
			if (materials.some((material) => material.transparent)) {
				sheer.push(mesh);
			}
		}
	});
	for (const material of cutting) {
		const basic = material as THREE.MeshBasicMaterial;
		// The map's own surfaces are the ones with baked light.
		const own = Boolean(basic.lightMap);
		basic.lightMap = null;
		cutAway(material, cut, own && !basic.transparent && !(basic.alphaTest > 0));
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
	renderer.setRenderTarget(null);
	renderer.clear();
	renderer.render(scene, camera);

	// The same again as heights, for the shadows.
	const heights = new THREE.WebGLRenderTarget(width, height, {
		magFilter: THREE.NearestFilter,
		minFilter: THREE.NearestFilter,
	});
	const low = box.min.y / scale;
	const span = Math.max(1, (box.max.y - box.min.y) / scale);
	cut.cutLow.value = low;
	cut.cutSpan.value = span;
	cut.cutPass.value = 1;
	for (const mesh of sheer) {
		mesh.visible = false;
	}
	renderer.setRenderTarget(heights);
	renderer.clear();
	renderer.render(scene, camera);
	cut.cutPass.value = 0;
	finish(renderer, {
		cell: job.cell,
		heights: heights.texture,
		low,
		pixelsPerHu: job.pixelsPerHu,
		span,
		walked,
	});
	heights.dispose();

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
	unlit.dispose();
	cut.cutFloors.value.dispose();
	cut.cutMask.value.dispose();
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
