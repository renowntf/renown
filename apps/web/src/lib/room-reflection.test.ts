import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";

import { readyReflection, roomReflection } from "./room-reflection";

/** A device that needs a few asks to finish its shaders. It writes down what
 * it was told. */
function device() {
	const log: string[] = [];
	const asked: number[] = [];
	const programs: { getUniforms: () => void; isReady: () => boolean }[] = [];
	let asks = 0;
	let lost = false;
	const named = (what: string, scene: THREE.Object3D) => {
		const { material } = scene as THREE.Mesh;
		log.push(`${what} ${(material as THREE.Material)?.name ?? "room"}`);
	};
	const renderer = {
		autoClear: true,
		capabilities: {
			getMaxAnisotropy: () => {
				asked.push(log.length);
				return 16;
			},
		},
		compile: (scene: THREE.Object3D) => {
			named("compile", scene);
			if (programs.length === 0) {
				programs.push({
					getUniforms: () => log.push("use"),
					isReady: () => {
						asks += 1;
						return asks > 3;
					},
				});
			}
		},
		getActiveCubeFace: () => 0,
		getActiveMipmapLevel: () => 0,
		getClearColor: (color: THREE.Color) => color,
		getContext: () => ({ isContextLost: () => lost }),
		getRenderTarget: () => null,
		info: { programs },
		render: (scene: THREE.Object3D) => named("draw", scene),
		setRenderTarget: () => undefined,
		state: { buffers: { depth: { getReversed: () => false } } },
		toneMapping: THREE.LinearToneMapping,
		xr: { enabled: false },
	};
	return {
		asked,
		asks: () => asks,
		log,
		lose: () => {
			lost = true;
		},
		renderer,
	};
}

describe("roomReflection", () => {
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

	test("draws only once every shader is ready", async () => {
		const { asks, log, renderer } = device();
		const texture = await roomReflection(
			THREE,
			renderer as unknown as THREE.WebGLRenderer
		);
		expect(texture.isTexture).toBe(true);
		expect(asks()).toBe(4);

		const ready = log.indexOf("use");
		const of = (what: string, entries: string[]) =>
			entries.map((entry) => entry.replace(`${what} `, ""));
		const compiled = of("compile", log.slice(0, ready));
		const drawn = of("draw", log.slice(ready + 1));
		// The same materials in the same order, so no shader comes cold.
		expect(drawn.length).toBeGreaterThan(0);
		expect(drawn).toEqual(compiled);
		expect(new Set(drawn).has("PMREMGGXConvolution")).toBe(true);
	});

	test("asks what the device can do before it has any work", async () => {
		const { asked, renderer } = device();
		await roomReflection(THREE, renderer as unknown as THREE.WebGLRenderer);
		expect(asked).toEqual([0]);
	});

	test("draws nothing once its canvas went away", async () => {
		const { asks, log, lose, renderer } = device();
		const made = roomReflection(
			THREE,
			renderer as unknown as THREE.WebGLRenderer
		);
		lose();
		const texture = await made;
		expect(texture.isTexture).toBe(true);
		expect(asks()).toBe(0);
		expect(log.some((entry) => entry.startsWith("draw"))).toBe(false);
	});

	test("readies a drawing that other code does", async () => {
		const { log, renderer } = device();
		const gl = renderer as unknown as THREE.WebGLRenderer;
		const ready = await readyReflection(THREE, gl, new RoomEnvironment(), 0.04);
		expect(log.at(-1)).toBe("use");
		const compiled = log.slice(0, -1).map((entry) => entry.split(" ")[1]);
		log.length = 0;
		// As the vendored light of lib/tf-stage draws it.
		new THREE.PMREMGenerator(gl).fromScene(new RoomEnvironment(), 0.04);
		expect(log.length).toBeGreaterThan(0);
		expect(log).toEqual(compiled.map((material) => `draw ${material}`));
		ready.dispose();
	});

	test("leaves the renderer's own settings alone", async () => {
		const { renderer } = device();
		await roomReflection(THREE, renderer as unknown as THREE.WebGLRenderer);
		expect(renderer.autoClear).toBe(true);
		expect(renderer.toneMapping).toBe(THREE.LinearToneMapping);
	});
});
