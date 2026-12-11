// Australium gold: a polished, warm metal. Its shine comes from a reflected
// studio room (three's RoomEnvironment, made on the fly, so no picture file)
// and from the stage's lights (bar-stage.ts). The stamp's canvases give the
// raised Rosette its relief and its dark crease.

import type * as Three from "three";

import type { StampCanvases } from "./logo-stamp";

/** The metal. Designer's dials. */
export const GOLD_LOOK = {
	/** Australium's warm, slightly orange gold. */
	color: 0xf2_a9_3b,
	/** 0 is a mirror, 1 is matt. Polished, with a little bloom on the shine. */
	roughness: 0.24,
	/** A thin lacquer over the metal: the hard white glint on top. */
	clearcoat: 0.25,
	clearcoatRoughness: 0.12,
	/** How strongly the room shows in the metal. */
	reflection: 0.85,
	/** How high the stamp stands. */
	stampDepth: 2.4,
} as const;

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
		roughness: GOLD_LOOK.roughness,
	});
}

/** The studio room the metal reflects, made once for the renderer. */
export async function goldRoom(
	THREE: typeof Three,
	renderer: Three.WebGLRenderer
): Promise<Three.Texture> {
	const { RoomEnvironment } = await import(
		"three/examples/jsm/environments/RoomEnvironment.js"
	);
	const pmrem = new THREE.PMREMGenerator(renderer);
	const room = pmrem.fromScene(new RoomEnvironment(), 0.03).texture;
	pmrem.dispose();
	return room;
}
