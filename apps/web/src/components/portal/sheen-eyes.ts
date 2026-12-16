// Professional Killstreak eyes on the 3D merc: when the weapon in his hands
// is a Professional Killstreak one (TF2's killstreak tier 3), his eyes burn
// in the weapon's sheen colour, a small flame streaming back from each eye
// the way TF2 draws it. The flames start at TF2's own eye glow attachments
// (eyeglow_L and eyeglow_R on bip_head, kept in the class model's extras),
// so they sit where the game puts them, Pyro's mask included, and the
// eyeballs glow with them where the model has eyeballs.
//
// The sparks live in the scene, so a turning merc leaves his trail behind
// him, as in the game. With reduced motion the flames are one still frame
// on the turntable, glowing but not moving. Low performance mode never
// loads the stage at all (merc-stage.tsx).
//
// merc-stage-scene.ts calls this; ported from the eye trail of the killstreaker
// study (pending-sheens-3d).

import { sheens, type TfClassId, type TfClassLoadout } from "@renown/game-data";
import type * as Three from "three";
import type { GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";

import { ITEM_MARK } from "@/lib/tf-stage/dress";
import type { BuiltMerc } from "@/lib/tf-stage/merc-build";
import { mercOutfit, tfCatalog, wornEntry } from "@/lib/tf-stage-renown/catalog";

import { materialsOf } from "./merc-stage-kit";

/** TF2's killstreak tier for a Professional Killstreak weapon. */
export const PRO_KILLSTREAK = 3;
/** The eyes of a RED merc with Team Shine (or no sheen read). */
const EYES_RED = "#ff4632";
/** The most sparks alive at once: two eyes, 70 a second, under 0.4 s each. */
const POOL = 160;
/** Sparks a second, from each eye. */
const RATE = 70;
/** The longest step simulated at once, so a stall resumes and never jumps. */
const MAX_STEP = 1 / 20;
/** A still frame (reduced motion) runs this long first, then holds. */
const WARM_UP = 1.4;
/** The Heavy's eyes are this far apart, in model units: the sizes below are
 * his, and other classes scale from their own eyes. */
const HEAVY_EYES = 0.08;
/** A little larger than life, so the flames read at the size of a card. */
const BOOST = 1.35;

const EYEBALL = /eyeball/i;

/** A dressed merc: the class, the loadout and the slot he holds. */
export interface EyesDressing {
	classId: TfClassId;
	hold?: string;
	loadout: TfClassLoadout;
}

/** The eye colour for the weapon in his hands, or null when it is not a
 * Professional Killstreak weapon. */
export async function killstreakEyeTint(
	dressing: EyesDressing
): Promise<string | null> {
	const catalog = await tfCatalog(dressing.classId).catch(() => null);
	if (!catalog) {
		return null;
	}
	const { held } = mercOutfit(catalog, dressing.loadout, {
		hold: dressing.hold,
	});
	if (!held) {
		return null;
	}
	const item = dressing.loadout.find(
		(worn) => wornEntry(catalog, worn)?.s === held
	);
	if (!item || (item.killstreak ?? 0) < PRO_KILLSTREAK) {
		return null;
	}
	const color = sheens.find((entry) => entry.sheen === item.sheen)?.color;
	return color && color !== "team" ? color : EYES_RED;
}

const SPARK_VERTEX = `
attribute vec4 aColor;
attribute float aSize;
uniform float uScale;
varying vec4 vColor;
void main() {
	vec4 view = modelViewMatrix * vec4(position, 1.0);
	gl_Position = projectionMatrix * view;
	gl_PointSize = aSize * uScale / -view.z;
	vColor = aColor;
}`;

/** A soft round spark with a hot centre, added to the picture as light. */
const SPARK_FRAGMENT = `
varying vec4 vColor;
void main() {
	float d = length(gl_PointCoord - 0.5) * 2.0;
	if (d > 1.0) discard;
	float glow = (1.0 - d) * (1.0 - d);
	float core = pow(max(1.0 - d * 3.0, 0.0), 2.0);
	vec3 color = mix(vColor.rgb, vec3(1.0), core * 0.7);
	float a = vColor.a * (glow + core);
	gl_FragColor = vec4(color * a, min(a, 1.0) * 0.6);
}`;

interface Attachment {
	bone: string;
	local: number[];
	name: string;
}

export interface KillstreakEyes {
	/** Hands over the dressed merc and his model, once he is on the stage. */
	attach: (merc: BuiltMerc, gltf: GLTF) => void;
	dispose: () => void;
	/** Moves the flames on by delta seconds, before the frame is drawn. */
	update: (
		delta: number,
		camera: Three.PerspectiveCamera,
		renderer: Three.WebGLRenderer
	) => void;
}

const valueAt = (list: Float32Array, i: number): number => list[i] ?? 0;
const rand = (low: number, high: number) => low + Math.random() * (high - low);

/** The eye glow attachment of that name, as a marker on its bone. */
function marker(
	THREE: typeof Three,
	merc: BuiltMerc,
	attachments: readonly Attachment[],
	name: string
): Three.Object3D | null {
	const found = attachments.find((entry) => entry.name === name);
	const bone =
		found?.bone === "bip_head" && merc.head
			? merc.head
			: found
				? merc.root.getObjectByName(found.bone)
				: undefined;
	if (!(found && bone)) {
		return null;
	}
	// Source's 3x4 matrix, row by row: the place is its last column.
	const at = new THREE.Object3D();
	at.position.set(
		found.local[3] ?? 0,
		found.local[7] ?? 0,
		found.local[11] ?? 0
	);
	bone.add(at);
	return at;
}

/**
 * The eyes for a dressed merc: null without a loadout (a robot, a bare
 * merc). They stay dark until the held weapon proves Professional.
 */
export function createKillstreakEyes(
	THREE: typeof Three,
	scene: Three.Scene,
	turntable: Three.Object3D,
	dressing: EyesDressing | undefined,
	reducedMotion: boolean
): KillstreakEyes | null {
	if (!dressing) {
		return null;
	}
	let disposed = false;
	let tint: Three.Color | null = null;
	let model: { gltf: GLTF; merc: BuiltMerc } | null = null;
	let rig: {
		eyes: [Three.Object3D, Three.Object3D];
		glowing: Three.MeshStandardMaterial[];
		head: Three.Object3D;
		points: Three.Points;
		scale: number;
	} | null = null;

	// The sparks: plain arrays, copied to the GPU each frame.
	const pos = new Float32Array(POOL * 3);
	const vel = new Float32Array(POOL * 3);
	const color = new Float32Array(POOL * 4);
	const size = new Float32Array(POOL);
	const age = new Float32Array(POOL);
	const life = new Float32Array(POOL);
	let alive = 0;
	let due = 0;
	let time = 0;
	let warm = false;
	const space = reducedMotion ? turntable : scene;
	/** Pixels per scene unit at one unit away, for the sparks' sizes. */
	const pointScale = { value: 1 };
	const geometry = new THREE.BufferGeometry();
	geometry.setAttribute("position", new THREE.BufferAttribute(pos, 3));
	geometry.setAttribute("aColor", new THREE.BufferAttribute(color, 4));
	geometry.setAttribute("aSize", new THREE.BufferAttribute(size, 1));
	geometry.setDrawRange(0, 0);
	const material = new THREE.ShaderMaterial({
		blendDst: THREE.OneFactor,
		blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
		blending: THREE.CustomBlending,
		blendSrc: THREE.OneFactor,
		blendSrcAlpha: THREE.OneFactor,
		depthWrite: false,
		fragmentShader: SPARK_FRAGMENT,
		transparent: true,
		uniforms: { uScale: pointScale },
		vertexShader: SPARK_VERTEX,
	});

	const left = new THREE.Vector3();
	const right = new THREE.Vector3();
	const middle = new THREE.Vector3();
	const across = new THREE.Vector3();
	const forward = new THREE.Vector3();
	const centre = new THREE.Vector3();
	const up = new THREE.Vector3(0, 1, 0);
	const buffer = new THREE.Vector2();

	function build() {
		if (disposed || rig || !(tint && model)) {
			return;
		}
		const { gltf, merc } = model;
		const attachments =
			(gltf.userData as { attachments?: Attachment[] }).attachments ?? [];
		const eyeL = marker(THREE, merc, attachments, "eyeglow_L");
		const eyeR = marker(THREE, merc, attachments, "eyeglow_R");
		if (!(eyeL && eyeR && merc.head)) {
			eyeL?.removeFromParent();
			eyeR?.removeFromParent();
			return;
		}
		const glowing: Three.MeshStandardMaterial[] = [];
		merc.root.traverse((child) => {
			const mesh = child as Three.Mesh;
			if (!mesh.isMesh || mesh.userData[ITEM_MARK]) {
				return;
			}
			for (const each of materialsOf(mesh)) {
				const standard = each as Three.MeshStandardMaterial;
				if (standard.isMeshStandardMaterial && EYEBALL.test(each.name)) {
					glowing.push(standard);
				}
			}
		});
		const spacing = eyeL
			.getWorldPosition(left)
			.distanceTo(eyeR.getWorldPosition(right));
		const points = new THREE.Points(geometry, material);
		points.frustumCulled = false;
		points.renderOrder = 2;
		space.add(points);
		rig = {
			eyes: [eyeL, eyeR],
			glowing,
			head: merc.head,
			points,
			scale: ((spacing || HEAVY_EYES) / HEAVY_EYES) * BOOST,
		};
	}

	killstreakEyeTint(dressing)
		.then((found) => {
			if (found) {
				tint = new THREE.Color(found);
				build();
			}
		})
		.catch(() => undefined);

	/** Where the eyes are now, in the sparks' space, and which way is out of
	 * the face. */
	function readFace(
		eyes: [Three.Object3D, Three.Object3D],
		head: Three.Object3D
	) {
		space.worldToLocal(eyes[0].getWorldPosition(left));
		space.worldToLocal(eyes[1].getWorldPosition(right));
		space.worldToLocal(head.getWorldPosition(centre));
		middle.copy(left).add(right).multiplyScalar(0.5);
		across.copy(right).sub(left).setY(0).normalize();
		forward.crossVectors(across, up).normalize();
		// Out of the face: away from the head's bone.
		if (forward.dot(centre.sub(middle)) > 0) {
			forward.negate();
		}
	}

	function emitAt(eye: Three.Vector3, scale: number) {
		if (alive >= POOL) {
			return;
		}
		const i = alive;
		alive += 1;
		pos.set([eye.x, eye.y, eye.z], i * 3);
		vel.set(
			[
				(-forward.x * 0.3 + rand(-0.02, 0.02)) * scale,
				rand(0.04, 0.1) * scale,
				(-forward.z * 0.3 + rand(-0.02, 0.02)) * scale,
			],
			i * 3
		);
		age[i] = 0;
		life[i] = rand(0.25, 0.38);
	}

	function drop(i: number) {
		alive -= 1;
		if (i === alive) {
			return;
		}
		pos.copyWithin(i * 3, alive * 3, alive * 3 + 3);
		vel.copyWithin(i * 3, alive * 3, alive * 3 + 3);
		age[i] = valueAt(age, alive);
		life[i] = valueAt(life, alive);
	}

	function simulate(dt: number, scale: number) {
		time += dt;
		due += RATE * dt;
		while (due >= 1) {
			emitAt(left, scale);
			emitAt(right, scale);
			due -= 1;
		}
		for (let i = alive - 1; i >= 0; i -= 1) {
			age[i] = valueAt(age, i) + dt;
			if (valueAt(age, i) >= valueAt(life, i)) {
				drop(i);
				continue;
			}
			for (let axis = 0; axis < 3; axis += 1) {
				const k = i * 3 + axis;
				pos[k] = valueAt(pos, k) + valueAt(vel, k) * dt;
			}
		}
	}

	/** Sizes and colours for the GPU: hot sparks run toward white. */
	function paint(color3: Three.Color, scale: number) {
		for (let i = 0; i < alive; i += 1) {
			const t = valueAt(age, i) / valueAt(life, i);
			const hot = Math.max(0, Math.min(1, 0.9 - t)) * 0.55;
			color[i * 4] = color3.r + (1 - color3.r) * hot;
			color[i * 4 + 1] = color3.g + (1 - color3.g) * hot;
			color[i * 4 + 2] = color3.b + (1 - color3.b) * hot;
			color[i * 4 + 3] = (1 - t) ** 1.4 * 0.75;
			size[i] = 0.06 * (1 - t * 0.5) * scale;
		}
		geometry.setDrawRange(0, alive);
		for (const name of ["position", "aColor", "aSize"]) {
			const attribute = geometry.getAttribute(name) as Three.BufferAttribute;
			attribute.needsUpdate = true;
		}
	}

	return {
		attach(merc, gltf) {
			model = { gltf, merc };
			build();
		},
		dispose() {
			disposed = true;
			if (rig) {
				rig.points.removeFromParent();
				for (const eye of rig.eyes) {
					eye.removeFromParent();
				}
			}
			rig = null;
			geometry.dispose();
			material.dispose();
		},
		update(delta, camera, renderer) {
			if (!(rig && tint)) {
				return;
			}
			readFace(rig.eyes, rig.head);
			renderer.getDrawingBufferSize(buffer);
			pointScale.value =
				buffer.y / (2 * Math.tan((camera.fov * Math.PI) / 360));
			if (!reducedMotion) {
				simulate(Math.min(delta, MAX_STEP), rig.scale);
			} else if (!warm) {
				for (let t = 0; t < WARM_UP; t += 1 / 30) {
					simulate(1 / 30, rig.scale);
				}
				warm = true;
			}
			paint(tint, rig.scale);
			// The eyeballs glow with a flame's flicker.
			const flicker = reducedMotion
				? 1
				: 0.85 + 0.15 * Math.sin(time * 23) * Math.sin(time * 7.3);
			for (const eyeball of rig.glowing) {
				eyeball.emissive.copy(tint);
				eyeball.emissiveIntensity = 1.6 * flicker;
			}
		},
	};
}
