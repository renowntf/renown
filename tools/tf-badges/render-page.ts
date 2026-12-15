// The page render.ts draws with: the site's badge, one level at a time.

import * as THREE from "three";

import {
	BADGE_CAMERA,
	loadBadge,
} from "../../apps/web/src/components/badge-3d/badge-model";

/** Drawn this much larger and scaled down, for clean edges. */
const OVER = 4;

const renderer = new THREE.WebGLRenderer({
	alpha: true,
	antialias: true,
	preserveDrawingBuffer: true,
});
renderer.setClearColor(0, 0);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(BADGE_CAMERA.fov, 1, 1, 200);
camera.position.set(0, 0, BADGE_CAMERA.distance);
const badge = await loadBadge(THREE);
scene.add(badge.root);

/** Halves the picture until it is the size asked for. */
function draw(level: number, size: number): HTMLCanvasElement {
	renderer.setSize(size * OVER, size * OVER, false);
	badge.wear(level);
	renderer.render(scene, camera);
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
	return from;
}

Object.assign(window, {
	badge: {
		one: (level: number, size: number, type: string) =>
			draw(level, size).toDataURL(type, 0.9),
		sheet(skin: number, size: number) {
			const sheet = document.createElement("canvas");
			sheet.width = size * 5;
			sheet.height = size * 5;
			const ctx = sheet.getContext("2d") as CanvasRenderingContext2D;
			for (let n = 0; n < 25; n++) {
				ctx.drawImage(
					draw(skin * 25 + n + 1, size),
					(n % 5) * size,
					Math.floor(n / 5) * size
				);
			}
			return sheet.toDataURL("image/webp", 0.86);
		},
	},
});
