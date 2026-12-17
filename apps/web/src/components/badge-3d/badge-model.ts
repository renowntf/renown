// TF2's own Casual badge, dressed for a level: Valve's model
// (models/vgui/12v12_badge.mdl) with the stars, bullets, plates and banner
// the game puts on it, in the paints of its 48 skins. The files come from
// tools/tf-badges. The light follows the game's badge panel
// (pvprankpanel.res) and its materials: a ramp for the light, a hard shine,
// a cubemap on the metal and the glow the badge has where it faces you.

import { casualBadge } from "@renown/game-data";
import type * as Three from "three";

import { modelFiles } from "@/lib/model-files";

import { BADGE_PAINTS, BADGE_SKINS, type BadgePaint } from "./badge-paints";

/** Where the badge's files are. */
export const BADGE_FILES = {
	env: "/assets/tf2/badges/badge-env.webp",
	model: "/assets/tf2/badges/badge.glb",
	ramp: "/assets/tf2/badges/badge-ramp.webp",
} as const;

/** The camera stands as in the game: 45 units away. The lens is narrowed so
 * the badge fills the picture. */
export const BADGE_CAMERA = { distance: 45, fov: 54 } as const;

const VERTEX = /* glsl */ `
varying vec2 vUv;
varying vec3 vNormal;
varying vec3 vWorld;
void main() {
	vUv = uv;
	vNormal = normalize(mat3(modelMatrix) * normal);
	vec4 world = modelMatrix * vec4(position, 1.0);
	vWorld = world.xyz;
	gl_Position = projectionMatrix * viewMatrix * world;
}`;

const FRAGMENT = /* glsl */ `
uniform sampler2D paintMap;
uniform sampler2D shineMap;
uniform sampler2D envMap;
uniform sampler2D rampMap;
uniform vec3 color;
uniform vec3 env;
uniform float contrast;
uniform vec3 glow;
uniform vec3 glowRange;
uniform vec3 shine;
uniform float shineExponent;
uniform vec3 shineFresnel;
varying vec2 vUv;
varying vec3 vNormal;
varying vec3 vWorld;

const float PI = 3.141592653589793;
const vec3 AMBIENT = vec3(0.16);

vec3 skyAt(vec3 dir) {
	// Back to Source's axes: +x ahead, +y left, +z up.
	vec3 d = vec3(dir.z, dir.x, dir.y);
	float turn = atan(d.y, d.x) / (2.0 * PI);
	return texture2D(envMap, vec2(fract(turn), 1.0 - acos(clamp(d.z, -1.0, 1.0)) / PI)).rgb;
}

float fresnelOf(float facing) {
	float f = (1.0 - facing) * (1.0 - facing);
	return f > 0.5
		? mix(shineFresnel.y, shineFresnel.z, 2.0 * f - 1.0)
		: mix(shineFresnel.x, shineFresnel.y, 2.0 * f);
}

void lamp(vec3 to, float power, float glossy, vec3 normal, vec3 eye, inout vec3 diffuse, inout vec3 gloss) {
	float facing = dot(normal, to);
	diffuse += 2.0 * power * texture2D(rampMap, vec2(facing * 0.5 + 0.5, 0.5)).rgb;
	float glint = max(dot(reflect(-eye, normal), to), 0.0);
	gloss += glossy * pow(glint, shineExponent) * max(facing, 0.0);
}

void main() {
	vec3 normal = normalize(vNormal);
	vec3 eye = normalize(cameraPosition - vWorld);
	float facing = clamp(dot(normal, eye), 0.0, 1.0);
	vec3 base = texture2D(paintMap, vUv).rgb * color;
	float mask = texture2D(shineMap, vUv).b;

	vec3 diffuse = AMBIENT;
	vec3 gloss = vec3(0.0);
	lamp(normalize(vec3(0.65, -0.2, 0.6)), 0.22, 0.2, normal, eye, diffuse, gloss);
	lamp(normalize(vec3(-0.35, 0.75, 0.75)), 0.5, 0.03, normal, eye, diffuse, gloss);

	vec3 lit = base * diffuse;
	float glowing = clamp(pow(facing, glowRange.z) * (glowRange.y - glowRange.x) + glowRange.x, 0.0, 1.0);
	lit = mix(lit, glow * base, mask * glowing);

	vec3 sky = skyAt(reflect(-eye, normal));
	sky = mix(sky, sky * sky, contrast);
	lit += gloss * shine * mask * fresnelOf(facing);
	lit += sky * env * mask;

	gl_FragColor = vec4(lit, 1.0);
	#include <colorspace_fragment>
}`;

export interface BadgeParts {
	/** Every choice of every body group, hidden until a level asks for it. */
	root: Three.Group;
	/** Puts a level's parts and paints on. */
	wear: (level: number) => void;
}

/** `$color2` is written as a screen colour; light is worked out in linear. */
function linear([r = 1, g = 1, b = 1]: readonly number[], THREE: typeof Three) {
	const out = new THREE.Color();
	out.setRGB(r, g, b, THREE.SRGBColorSpace);
	return new THREE.Vector3(out.r, out.g, out.b);
}

function vector([x = 0, y = 0, z = 0]: readonly number[], THREE: typeof Three) {
	return new THREE.Vector3(x, y, z);
}

function shaderFor(
	THREE: typeof Three,
	maps: { env: Three.Texture; ramp: Three.Texture },
	own: { paint: Three.Texture; shine: Three.Texture }
): Three.ShaderMaterial {
	return new THREE.ShaderMaterial({
		fragmentShader: FRAGMENT,
		uniforms: {
			color: { value: new THREE.Vector3() },
			contrast: { value: 0 },
			env: { value: new THREE.Vector3() },
			envMap: { value: maps.env },
			glow: { value: new THREE.Vector3() },
			glowRange: { value: new THREE.Vector3() },
			paintMap: { value: own.paint },
			rampMap: { value: maps.ramp },
			shine: { value: new THREE.Vector3() },
			shineExponent: { value: 1 },
			shineFresnel: { value: new THREE.Vector3() },
			shineMap: { value: own.shine },
		},
		vertexShader: VERTEX,
	});
}

function putPaint(
	THREE: typeof Three,
	material: Three.ShaderMaterial,
	paint: BadgePaint
) {
	const values: Record<string, unknown> = {
		color: linear(paint.color, THREE),
		contrast: paint.contrast,
		env: vector(paint.env, THREE),
		glow: vector(paint.glow, THREE),
		glowRange: vector(paint.glowRange, THREE),
		shine: vector(paint.shine, THREE),
		shineExponent: paint.shineExponent,
		shineFresnel: vector(paint.shineFresnel, THREE),
	};
	for (const [name, value] of Object.entries(values)) {
		const uniform = material.uniforms[name];
		if (uniform) {
			uniform.value = value;
		}
	}
}

/** Loads the badge once; `wear` then dresses it for any level. */
export async function loadBadge(THREE: typeof Three): Promise<BadgeParts> {
	const { GLTFLoader } = await import(
		"three/examples/jsm/loaders/GLTFLoader.js"
	);
	const pictures = new THREE.TextureLoader();
	const [gltf, env, ramp] = await Promise.all([
		// The model, downloaded with tries and logged.
		modelFiles(new GLTFLoader()).loadAsync(BADGE_FILES.model),
		pictures.loadAsync(BADGE_FILES.env),
		pictures.loadAsync(BADGE_FILES.ramp),
	]);
	env.colorSpace = THREE.SRGBColorSpace;
	env.wrapS = THREE.RepeatWrapping;
	env.generateMipmaps = false;
	env.minFilter = THREE.LinearFilter;
	ramp.colorSpace = THREE.SRGBColorSpace;
	ramp.generateMipmaps = false;
	ramp.minFilter = THREE.LinearFilter;

	const made = new Map<string, Three.ShaderMaterial>();
	gltf.scene.traverse((node) => {
		const mesh = node as Three.Mesh;
		if (!mesh.isMesh) {
			return;
		}
		const from = mesh.material as Three.MeshStandardMaterial;
		let material = made.get(from.name);
		if (!material) {
			const own = {
				paint: from.map as Three.Texture,
				shine: from.metalnessMap as Three.Texture,
			};
			own.paint.anisotropy = 8;
			material = shaderFor(THREE, { env, ramp }, own);
			made.set(from.name, material);
		}
		mesh.material = material;
	});

	const groups = [...gltf.scene.children];
	function wear(level: number) {
		const badge = casualBadge(level);
		const on = new Set([
			"body_0",
			"logo_0",
			`stars_${badge.stars}`,
			`bullets_${badge.bullets}`,
			`plates_${badge.plates}`,
			`banner_${badge.banner}`,
		]);
		for (const node of groups) {
			node.visible = on.has(node.name);
		}
		const skin = BADGE_SKINS[badge.skin];
		for (const slot of ["main", "color"] as const) {
			const material = made.get(slot);
			const paint = skin && BADGE_PAINTS[skin[slot]];
			if (material && paint) {
				putPaint(THREE, material, paint);
			}
		}
	}

	return { root: gltf.scene, wear };
}
