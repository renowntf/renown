// How the lobby's live map is drawn (map-scene.ts): every surface is its
// texture times the light the map compiler baked on it, the lightmap atlas
// for the world and a colour on each vertex for the props, by the mark the
// converter left on its material (tools/map3d/convert.py). The sky shows
// as the game shows it, and light shafts add light.

import type * as Three from "three";

/** Whether a mesh belongs to the map's 3D skybox: the hills, cliffs and far
 * buildings the converter stands at full size around the map. */
export function inSkybox(object: Three.Object3D): boolean {
	for (let node: Three.Object3D | null = object; node; node = node.parent) {
		if (node.userData?.sky3d) {
			return true;
		}
	}
	return false;
}

/** The props' baked light: 3 bytes for each vertex of each prop, packed
 * with gzip. Null when it cannot be read; the props then take an even
 * light. */
export async function loadPropLight(
	url: string
): Promise<Uint8Array | null> {
	try {
		const response = await fetch(url);
		if (!(response.ok && response.body && "DecompressionStream" in window)) {
			return null;
		}
		const plain = response.body.pipeThrough(new DecompressionStream("gzip"));
		return new Uint8Array(await new Response(plain).arrayBuffer());
	} catch {
		return null;
	}
}

/** The byte of a light as bright as the texture itself, for props whose
 * baked light is missing: the bytes hold the square root of the light over
 * its range of 4. */
const EVEN_LIGHT = 128;

/** Gives a prop its own light. A model is stored once however often it
 * stands on the map, so each standing copy gets a geometry that shares the
 * model's shape and adds its own colours: its node says where its vertices
 * start in the light file (userData.light), and each vertex carries its
 * number in its second texture coordinate, since packing reorders them. */
function lightProp(
	THREE: typeof Three,
	mesh: Three.Mesh,
	propLight: Uint8Array | null
) {
	let start: number | null = null;
	for (let node: Three.Object3D | null = mesh; node; node = node.parent) {
		if (typeof node.userData?.light === "number") {
			start = node.userData.light;
			break;
		}
	}
	const { geometry: shape } = mesh;
	const numbers = shape.getAttribute("uv1");
	const { count } = shape.getAttribute("position");
	const colors = new Uint8Array(count * 3).fill(EVEN_LIGHT);
	if (propLight && start !== null && numbers) {
		for (let i = 0; i < count; i += 1) {
			const from = (start + Math.round(numbers.getX(i))) * 3;
			if (from + 2 < propLight.length) {
				colors[i * 3] = propLight[from] ?? EVEN_LIGHT;
				colors[i * 3 + 1] = propLight[from + 1] ?? EVEN_LIGHT;
				colors[i * 3 + 2] = propLight[from + 2] ?? EVEN_LIGHT;
			}
		}
	}
	const own = new THREE.BufferGeometry();
	own.setIndex(shape.index);
	own.setAttribute("position", shape.getAttribute("position"));
	const uv = shape.getAttribute("uv");
	if (uv) {
		own.setAttribute("uv", uv);
	}
	own.setAttribute("color", new THREE.BufferAttribute(colors, 3, true));
	own.boundingBox = shape.boundingBox;
	own.boundingSphere = shape.boundingSphere;
	mesh.geometry = own;
}

/** The material a map surface is drawn with, by the converter's mark on it
 * (tools/map3d/convert.py). */
function bakedMaterial(
	THREE: typeof Three,
	source: Three.MeshStandardMaterial,
	fog: boolean,
	light: Three.Texture,
	range: number
): Three.Material {
	const extras = source.userData ?? {};
	const common = {
		alphaTest: source.alphaTest,
		color: source.color,
		depthWrite: !source.transparent,
		fog,
		map: source.map,
		side: THREE.DoubleSide,
		transparent: source.transparent,
	};
	if (extras.sky) {
		// The sky's pictures are as the game shows them: no exposure.
		return new THREE.MeshBasicMaterial({
			...common,
			depthTest: false,
			depthWrite: false,
			fog: false,
			toneMapped: false,
		});
	}
	if (extras.additive) {
		// Light shafts and glows add light; drawn solid they are white slabs.
		return new THREE.MeshBasicMaterial({
			...common,
			blending: THREE.AdditiveBlending,
			depthWrite: false,
			transparent: true,
		});
	}
	if (extras.lightmap) {
		// Texture times baked light: the atlas holds the light over its range,
		// and three.js's basic shader divides light maps by pi.
		return new THREE.MeshBasicMaterial({
			...common,
			lightMap: light,
			lightMapIntensity: range * Math.PI,
		});
	}
	if (extras.prop) {
		// Texture times the light baked on the prop's vertices: the colours
		// hold the square root of the light over its range.
		const material = new THREE.MeshBasicMaterial({
			...common,
			vertexColors: true,
		});
		material.onBeforeCompile = (shader) => {
			shader.vertexShader = shader.vertexShader.replace(
				"#include <color_vertex>",
				`#include <color_vertex>
	vColor.rgb = vColor.rgb * vColor.rgb * ${range.toFixed(2)};`
			);
		};
		material.customProgramCacheKey = () => `baked-light:${range}`;
		return material;
	}
	return new THREE.MeshBasicMaterial(common);
}

export function dress(
	THREE: typeof Three,
	root: Three.Object3D,
	light: Three.Texture,
	propLight: Uint8Array | null,
	range: number,
	sky: Three.Object3D[]
) {
	// A material is shared by every mesh that uses it (a prop standing fifty
	// times), so each is made once.
	const made = new Map<string, Three.Material>();
	const sources = new Set<Three.Material>();
	root.traverse((child) => {
		const mesh = child as Three.Mesh;
		if (!mesh.isMesh) {
			return;
		}
		const source = mesh.material as Three.MeshStandardMaterial;
		const extras = source.userData ?? {};
		// The 3D skybox stands far past the map's fog; in game it has its own.
		const fog = !(extras.sky3d || inSkybox(mesh));
		sources.add(source);
		if (extras.sky) {
			if (source.map) {
				source.map.wrapS = THREE.ClampToEdgeWrapping;
				source.map.wrapT = THREE.ClampToEdgeWrapping;
			}
			mesh.renderOrder = -10;
			mesh.frustumCulled = false;
			sky.push(mesh);
		} else if (extras.additive) {
			mesh.renderOrder = 5;
		} else if (extras.prop) {
			lightProp(THREE, mesh, propLight);
		}
		const key = `${source.uuid}:${fog}`;
		const material =
			made.get(key) ?? bakedMaterial(THREE, source, fog, light, range);
		made.set(key, material);
		mesh.material = material;
	});
	for (const source of sources) {
		source.dispose();
	}
}
