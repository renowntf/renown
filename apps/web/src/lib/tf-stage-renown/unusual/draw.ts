// Draws the particles of one system: a square per particle that faces the
// camera, or a strip along its way for TF2's trails. The materials mix with
// the picture the way Valve's spritecard shader does, without the stage's
// lights or tone curve, as TF2 draws its effects.

import type * as Three from "three";

import { ITEM_MARK } from "../../tf-stage/dress";
import type { Draw, Sheet } from "./effect";
import { shownAt } from "./frames";
import { ageOf, type Live, type Particle } from "./live";
import { lengthOf, vec } from "./math";

const VERTEX = `
attribute vec3 iAt;
attribute vec4 iShape;
attribute vec3 iTail;
attribute vec4 iTint;
attribute vec4 iNow;
attribute vec4 iNext;
uniform float uToward;
varying vec2 vNow;
varying vec2 vNext;
varying float vMix;
varying vec4 vTint;

void main() {
	vec2 corner = position.xy;
	vec2 place = vec2(corner.x, -corner.y) * 0.5 + 0.5;
	vNow = mix(iNow.xy, iNow.zw, place);
	vNext = mix(iNext.xy, iNext.zw, place);
	vMix = iShape.w;
	vTint = iTint;
	vec3 at = (viewMatrix * vec4(iAt, 1.0)).xyz;
#ifdef TRAIL
	vec3 along = (viewMatrix * vec4(iTail, 0.0)).xyz;
	vec3 side = cross(along, at);
	side /= max(length(side), 1e-6);
	at += along * place.y + side * corner.x * iShape.x;
#else
	float s = sin(iShape.y);
	float c = cos(iShape.y);
	vec2 spun = vec2(corner.x * c - corner.y * s, corner.x * s + corner.y * c);
	spun *= iShape.x;
	spun.x *= iShape.z;
	#if defined(FLAT)
		at += (viewMatrix * vec4(spun.x, 0.0, -spun.y, 0.0)).xyz;
	#elif defined(UPRIGHT)
		vec3 up = (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz;
		vec3 right = cross(at, up);
		right /= max(length(right), 1e-6);
		at += right * spun.x + up * spun.y;
	#else
		at.xy += spun;
	#endif
#endif
	at -= normalize(at) * uToward;
	gl_Position = projectionMatrix * vec4(at, 1.0);
}
`;

/**
 * TF2 mixes its flames in linear light and the canvas mixes the finished
 * colours, where a thin flame comes out much too dark: the Burning Flames are
 * about a quarter covered each. One alone would need the power 1/2.2; a few
 * over each other, as in every fire, come out as in TF2 with this one.
 */
const FLAME_COVER = 0.65;
/** A factor on linear light, as a factor on a finished colour. */
const TO_FINISHED = 1 / 2.2;
/**
 * TF2's flames are brighter still, most likely by the HDR scale at the end of
 * its shader. This number is fitted to a TF2 picture of the Burning Flames:
 * with less they stay brown, with more they turn yellow.
 */
const FLAME_LIGHT = 2;

const FRAGMENT = `
uniform sampler2D uSprite;
uniform float uPower;
uniform float uSelf;
varying vec2 vNow;
varying vec2 vNext;
varying float vMix;
varying vec4 vTint;

void main() {
	vec4 seen = mix(texture2D(uSprite, vNow), texture2D(uSprite, vNext), vMix);
	seen.rgb *= uPower;
#ifdef GLOW
	seen.a = pow(clamp(seen.a * vTint.a, 0.0, 1.0), float(${FLAME_COVER}));
	seen.rgb *= seen.a * pow(1.0 + uSelf * vTint.a, float(${TO_FINISHED}));
	seen.rgb *= vTint.rgb * float(${FLAME_LIGHT});
#else
	seen *= vTint;
#endif
	gl_FragColor = seen;
}
`;

/** Numbers of each particle on the graphics card. */
const PARTS = {
	iAt: 3,
	iNext: 4,
	iNow: 4,
	iShape: 4,
	iTail: 3,
	iTint: 4,
} as const;
type PartName = keyof typeof PARTS;

/** The stage camera's place and view, in TF2's inches. */
export interface Eye {
	x: number;
	y: number;
	z: number;
}

export interface Drawing {
	dispose: () => void;
	readonly mesh: Three.Mesh;
	/** Takes the system's particles over; `inch` is one TF2 inch here. */
	write: (inch: number, eye: Eye | null) => void;
}

function materialOf(
	THREE: typeof Three,
	draw: Draw,
	sprite: Three.Texture
): Three.ShaderMaterial {
	const over = draw.blend === "alpha" || draw.blend === "glow";
	const whole = draw.blend === "glow" || draw.blend === "light";
	const material = new THREE.ShaderMaterial({
		blendDst: over ? THREE.OneMinusSrcAlphaFactor : THREE.OneFactor,
		blendDstAlpha: over ? THREE.OneMinusSrcAlphaFactor : THREE.OneFactor,
		blending: THREE.CustomBlending,
		blendSrc: whole ? THREE.OneFactor : THREE.SrcAlphaFactor,
		// Added light leaves the canvas as see-through as it was.
		blendSrcAlpha: over ? THREE.OneFactor : THREE.ZeroFactor,
		defines: {
			...(draw.kind === "trail" ? { TRAIL: "" } : {}),
			...(draw.blend === "glow" ? { GLOW: "" } : {}),
			...(draw.flat ? { FLAT: "" } : {}),
			...(draw.upright ? { UPRIGHT: "" } : {}),
		},
		depthWrite: false,
		fragmentShader: FRAGMENT,
		side: THREE.DoubleSide,
		toneMapped: false,
		transparent: true,
		uniforms: {
			uPower: { value: draw.power ?? 1 },
			uSelf: { value: draw.self ?? 0 },
			uSprite: { value: sprite },
			uToward: { value: 0 },
		},
		vertexShader: VERTEX,
	});
	// The stage's ink outline (OutlineEffect) goes round bodies, not light.
	material.userData.outlineParameters = { visible: false };
	return material;
}

/** Farthest first, so a near particle lies over a far one. */
function sorted(particles: readonly Particle[], eye: Eye | null) {
	if (!eye) {
		return particles;
	}
	const far = ({ pos }: Particle) =>
		(pos.x - eye.x) ** 2 + (pos.y - eye.y) ** 2 + (pos.z - eye.z) ** 2;
	return particles
		.map((particle) => ({ away: far(particle), particle }))
		.sort((a, b) => b.away - a.away)
		.map(({ particle }) => particle);
}

/** A trail from its head back along its way, in inches. */
export function tailOf(
	{ pos, prev, trail }: Particle,
	{ fade = 0, max = 0, min = 0 }: Draw,
	age: number,
	step: number
) {
	const way = vec(prev.x - pos.x, prev.y - pos.y, prev.z - pos.z);
	const moved = lengthOf(way);
	if (moved < 1e-6) {
		return vec();
	}
	const grown = fade > 0 ? Math.min(age / fade, 1) : 1;
	const long =
		Math.min(Math.max((moved / step) * trail, min), max || min) * grown;
	const share = long / moved;
	return vec(way.x * share, way.y * share, way.z * share);
}

/**
 * A mesh for one system. `now` gives the system as it plays now: an effect
 * that starts over has a new one. `room` is the most particles it draws.
 */
export function drawSystem(
	THREE: typeof Three,
	now: () => Live | undefined,
	draw: Draw,
	sheet: Sheet | undefined,
	sprite: Three.Texture,
	{ order, room, step }: { order: number; room: number; step: number }
): Drawing {
	const geometry = new THREE.InstancedBufferGeometry();
	geometry.setAttribute(
		"position",
		new THREE.Float32BufferAttribute(
			[-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0],
			3
		)
	);
	geometry.setIndex([0, 1, 2, 0, 2, 3]);
	geometry.instanceCount = 0;
	// Not part of the merc's size: the stages frame him by his bounds.
	geometry.boundingBox = new THREE.Box3();
	geometry.boundingSphere = new THREE.Sphere();
	const attribute = (name: PartName) => {
		const made = new THREE.InstancedBufferAttribute(
			new Float32Array(room * PARTS[name]),
			PARTS[name]
		);
		made.setUsage(THREE.DynamicDrawUsage);
		geometry.setAttribute(name, made);
		return made;
	};
	const at = attribute("iAt");
	const next = attribute("iNext");
	const current = attribute("iNow");
	const shape = attribute("iShape");
	const tail = attribute("iTail");
	const tint = attribute("iTint");
	const parts = [at, current, next, shape, tail, tint];

	const material = materialOf(THREE, draw, sprite);
	const mesh = new THREE.Mesh(geometry, material);
	// Placed in the world by its own particles, not by the hat it hangs on.
	mesh.matrixAutoUpdate = false;
	mesh.matrixWorldAutoUpdate = false;
	mesh.frustumCulled = false;
	mesh.renderOrder = order;
	mesh.raycast = () => undefined;
	mesh.userData[ITEM_MARK] = true;

	const writeOne = (
		live: Live,
		particle: Particle,
		index: number,
		inch: number
	) => {
		const age = ageOf(live, particle);
		const { pos } = particle;
		at.setXYZ(index, pos.x * inch, pos.z * inch, -pos.y * inch);
		const shown = shownAt(sheet, draw, particle.sequence, age, particle.life);
		const [a = 0, b = 0, c = 1, d = 1] = shown.now;
		current.setXYZW(index, a, b, c, d);
		const [e = 0, f = 0, g = 1, h = 1] = shown.next;
		next.setXYZW(index, e, f, g, h);
		shape.setXYZW(
			index,
			particle.radius * inch,
			particle.roll,
			Math.cos(particle.yaw),
			shown.mix
		);
		if (draw.plain) {
			tint.setXYZW(index, 1, 1, 1, 1);
		} else {
			tint.setXYZW(
				index,
				particle.red,
				particle.green,
				particle.blue,
				particle.alpha
			);
		}
		if (draw.kind === "trail") {
			const { x, y, z } = tailOf(particle, draw, age, step);
			tail.setXYZ(index, x * inch, z * inch, -y * inch);
		}
	};

	return {
		dispose() {
			mesh.removeFromParent();
			geometry.dispose();
			material.dispose();
		},
		mesh,
		write(inch, eye) {
			const live = now();
			if (!live) {
				return;
			}
			const added = draw.blend === "add" || draw.blend === "light";
			// Light that only adds up looks the same in any order.
			const list = added ? live.particles : sorted(live.particles, eye);
			const count = Math.min(list.length, room);
			for (let index = 0; index < count; index += 1) {
				const particle = list[index];
				if (particle) {
					writeOne(live, particle, index, inch);
				}
			}
			geometry.instanceCount = count;
			const { uToward } = material.uniforms;
			if (uToward) {
				uToward.value = (draw.toward ?? 0) * inch;
			}
			for (const part of parts) {
				part.needsUpdate = true;
			}
		},
	};
}

