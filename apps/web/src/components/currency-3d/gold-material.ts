// Australium gold: a polished, warm metal. Polished metal is only as good as
// what it reflects, so the bar sits in its own small studio (goldRoom): a dark
// warm room with a big soft lamp overhead, two tall strip lights at the sides
// and an amber glow off the floor. Dark walls give the gold its deep amber
// shadows; the strips give the bright bands that slide along it as the stage
// turns the room (the sweep in bar-stage.ts). Built from shapes on the fly, so
// there is no picture file. The stamp's canvases (logo-stamp.ts) give the
// raised Rosette its relief, its crease, its frosted finish and the cast
// metal's faint blooms.

import type * as Three from "three";

import { sceneReflection } from "@/lib/room-reflection";

import type { StampCanvases } from "./logo-stamp";

/** The metal. Designer's dials. */
export const GOLD_LOOK = {
	/** A thin lacquer over the metal: the hard white glint on top. */
	clearcoat: 0.3,
	clearcoatRoughness: 0.08,
	/** Australium's warm, rich gold. */
	color: 0xff_bf_4a,
	/** How strongly the room shows in the metal. */
	reflection: 1.15,
	/** How high the stamp stands. */
	stampDepth: 3.2,
} as const;

/** Pixels to a side of the reflected room. At three.js's own 256 a device
 * without a fast graphics card draws on it for seconds, and every other 3D
 * picture on the page waits. At 64 the far corner of the gold goes dark. */
const ROOM_SIZE = 128;

/** A colour in linear light: red, green, blue. */
type StudioColor = readonly [number, number, number];

/** A small studio a shiny icon reflects: its lamps (glowing panels facing
 * the middle) and its walls, from floor through middle to ceiling. */
export interface StudioRoom {
	lamps: readonly {
		at: readonly [number, number, number];
		color: readonly [number, number, number];
		power: number;
		size: readonly [number, number];
	}[];
	walls: readonly [StudioColor, StudioColor, StudioColor];
}

/** The studio the gold reflects. Designer's dials: brightness, colour, place. */
const ROOM: StudioRoom = {
	lamps: [
		// The big soft lamp overhead and behind: the top face's shine.
		{ at: [0, 7, -5], color: [1, 0.95, 0.85], power: 3.2, size: [9, 4] },
		// A smaller lamp over the front left, for the near edges.
		{ at: [-3, 6, 4], color: [1, 0.93, 0.8], power: 2.5, size: [4, 2.5] },
		// The long strip at the right: the bright band that sweeps.
		{ at: [7, 1.2, 1.5], color: [1, 0.97, 0.9], power: 9, size: [0.9, 9] },
		// A softer strip behind on the left, so the far edges catch light.
		{ at: [-6.5, 1, -4], color: [1, 0.9, 0.75], power: 3.5, size: [1.4, 7] },
		// A warm card low in front: the front face's amber, brighter on top.
		{ at: [0, -4.5, 6], color: [1, 0.62, 0.22], power: 0.6, size: [12, 3] },
		{ at: [0, -2.2, 7], color: [1, 0.78, 0.4], power: 1.4, size: [12, 0.8] },
	],
	/** The walls: floor, middle and ceiling, in linear light. */
	walls: [
		[0.16, 0.08, 0.025],
		[0.1, 0.065, 0.04],
		[0.42, 0.36, 0.28],
	],
};

function textureOf(
	THREE: typeof Three,
	canvas: HTMLCanvasElement,
	color: boolean
): Three.CanvasTexture {
	const texture = new THREE.CanvasTexture(canvas);
	texture.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace;
	texture.anisotropy = 4;
	return texture;
}

/** The gold, with the Rosette stamped where the texture coordinates put it. */
export function goldMaterial(
	THREE: typeof Three,
	stamp: StampCanvases
): Three.MeshPhysicalMaterial {
	return new THREE.MeshPhysicalMaterial({
		bumpMap: textureOf(THREE, stamp.height, false),
		bumpScale: GOLD_LOOK.stampDepth,
		clearcoat: GOLD_LOOK.clearcoat,
		clearcoatRoughness: GOLD_LOOK.clearcoatRoughness,
		color: GOLD_LOOK.color,
		envMapIntensity: GOLD_LOOK.reflection,
		map: textureOf(THREE, stamp.shade, true),
		metalness: 1,
		// The finish map carries the roughness itself.
		roughness: 1,
		roughnessMap: textureOf(THREE, stamp.finish, false),
	});
}

/** The walls: a sphere seen from inside, dark below, lighter above. */
function walls(THREE: typeof Three, room: StudioRoom): Three.Mesh {
	const geometry = new THREE.SphereGeometry(12, 32, 16);
	const position = geometry.getAttribute("position");
	const colors: number[] = [];
	const [floor, middle, ceiling] = room.walls;
	for (let i = 0; i < position.count; i += 1) {
		const up = position.getY(i) / 12;
		const [from, to, t] = up < 0 ? [middle, floor, -up] : [middle, ceiling, up];
		colors.push(
			from[0] + (to[0] - from[0]) * t,
			from[1] + (to[1] - from[1]) * t,
			from[2] + (to[2] - from[2]) * t
		);
	}
	geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
	return new THREE.Mesh(
		geometry,
		new THREE.MeshBasicMaterial({ side: THREE.BackSide, vertexColors: true })
	);
}

/** The studio as a scene, ready to be turned into the reflected room. */
function studio(THREE: typeof Three, room: StudioRoom): Three.Scene {
	const scene = new THREE.Scene();
	scene.add(walls(THREE, room));
	for (const lamp of room.lamps) {
		const [r, g, b] = lamp.color;
		const panel = new THREE.Mesh(
			new THREE.PlaneGeometry(lamp.size[0], lamp.size[1]),
			new THREE.MeshBasicMaterial({
				color: new THREE.Color(r * lamp.power, g * lamp.power, b * lamp.power),
				side: THREE.DoubleSide,
			})
		);
		panel.position.set(lamp.at[0], lamp.at[1], lamp.at[2]);
		panel.lookAt(0, 0, 0);
		scene.add(panel);
	}
	return scene;
}

/** The studio room the metal reflects, made once for the renderer. */
export function goldRoom(
	THREE: typeof Three,
	renderer: Three.WebGLRenderer
): Promise<Three.Texture> {
	return studioRoom(THREE, renderer, ROOM);
}

/** A studio as the reflected room, made once for the renderer. */
export async function studioRoom(
	THREE: typeof Three,
	renderer: Three.WebGLRenderer,
	room: StudioRoom
): Promise<Three.Texture> {
	const scene = studio(THREE, room);
	const texture = await sceneReflection(
		THREE,
		renderer,
		scene,
		0.02,
		ROOM_SIZE
	);
	scene.traverse((part) => {
		if (part instanceof THREE.Mesh) {
			part.geometry.dispose();
			part.material.dispose();
		}
	});
	return texture;
}
