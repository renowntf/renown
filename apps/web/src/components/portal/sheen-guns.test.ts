import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import * as THREE from "three";

import type { ModelFiles } from "@/lib/model-files";
import type { WarmRenderer } from "@/lib/stage-warm-up";

import { sheenGuns } from "./sheen-guns";

/** A device whose one shader is ready when `compiled` says so, a scene, and
 * weapon files that are all a box. "gone" has no file. */
function stage(compiled = () => true) {
	const scene = new THREE.Scene();
	const log: string[] = [];
	const freed: string[] = [];
	const programs: { getUniforms: () => unknown; isReady: () => boolean }[] = [];
	const renderer: WarmRenderer = {
		compile: () => {
			log.push(`compile, ${scene.children.length} in the scene`);
			programs.push({
				getUniforms: () =>
					log.push(`use, ${scene.children.length} in the scene`),
				isReady: compiled,
			});
			return new Set();
		},
		// Without fences: each shader is asked by itself.
		getContext: () => ({}) as WebGL2RenderingContext,
		info: { programs },
		initTexture: () => log.push("texture"),
	};
	const files = {
		loadAsync: (url: string) => {
			log.push(`load ${url}`);
			if (url === "gone") {
				return Promise.reject(new Error("no file"));
			}
			const map = new THREE.Texture();
			const geometry = new THREE.BoxGeometry(1, 4, 1);
			map.addEventListener("dispose", () => freed.push("texture"));
			geometry.addEventListener("dispose", () => freed.push("geometry"));
			return Promise.resolve({
				scene: new THREE.Group().add(
					new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ map }))
				),
			});
		},
	} as unknown as ModelFiles;
	const guns = sheenGuns({
		camera: new THREE.PerspectiveCamera(),
		files,
		renderer,
		scene,
		THREE,
		uniforms: {
			uSheenAt: { value: 0 },
			uSheenPower: { value: 0 },
			uSheenTint: { value: new THREE.Color() },
		},
	});
	return { freed, guns, log, scene };
}

describe("sheenGuns", () => {
	const before = globalThis.requestAnimationFrame;
	beforeAll(() => {
		globalThis.requestAnimationFrame = (frame) => {
			setTimeout(frame, 0);
			return 0;
		};
	});
	afterAll(() => {
		globalThis.requestAnimationFrame = before;
	});

	test("a gun joins the scene once its textures and shaders are ready", async () => {
		const { guns, log, scene } = stage();
		const gun = await guns.gun("pistol");
		expect(log).toEqual([
			"load pistol",
			"texture",
			"compile, 0 in the scene",
			"use, 0 in the scene",
		]);
		expect(scene.children).toHaveLength(1);
		expect(scene.children[0]).toBe(gun as THREE.Group);
		// Hidden until a tile is drawn, which shows its own gun alone.
		expect(gun?.visible).toBe(false);
	});

	test("a weapon on many tiles is loaded once", async () => {
		const { guns, log, scene } = stage();
		const [one, two] = await Promise.all([
			guns.gun("pistol"),
			guns.gun("pistol"),
		]);
		expect(one).toBe(two);
		expect(log.filter((entry) => entry === "load pistol")).toHaveLength(1);
		expect(scene.children).toHaveLength(1);
	});

	test("a page left while a gun is readied frees it and never shows it", async () => {
		let asked = 0;
		let leave = () => undefined as unknown;
		const { freed, guns, log, scene } = stage(() => {
			asked += 1;
			if (asked === 2) {
				leave();
			}
			return false;
		});
		leave = guns.dispose;
		expect(await guns.gun("pistol")).toBeNull();
		expect(log).not.toContain("use, 0 in the scene");
		expect(scene.children).toHaveLength(0);
		expect(freed.sort()).toEqual(["geometry", "texture"]);
	});

	test("frees the guns it shows", async () => {
		const { freed, guns } = stage();
		await guns.gun("pistol");
		expect(freed).toHaveLength(0);
		guns.dispose();
		expect(freed.sort()).toEqual(["geometry", "texture"]);
	});

	test("a weapon without its file is none", async () => {
		const { guns, scene } = stage();
		expect(await guns.gun("gone")).toBeNull();
		expect(scene.children).toHaveLength(0);
	});
});
