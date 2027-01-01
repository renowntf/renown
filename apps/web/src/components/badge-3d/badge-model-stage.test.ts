import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";

import type { StageKit } from "@/lib/tf-stage/kit";

import { modelStage } from "./badge-model-stage";

/** A device that has its shaders ready on the third ask. */
function device() {
	const log: string[] = [];
	const programs: { getUniforms: () => void; isReady: () => boolean }[] = [];
	let asks = 0;
	const renderer = {
		autoClear: true,
		capabilities: { getMaxAnisotropy: () => 16 },
		compile: () => {
			log.push("compile");
			if (programs.length === 0) {
				programs.push({
					getUniforms: () => log.push("use"),
					isReady: () => {
						asks += 1;
						return asks > 2;
					},
				});
			}
		},
		getActiveCubeFace: () => 0,
		getActiveMipmapLevel: () => 0,
		getClearColor: (color: THREE.Color) => color,
		getContext: () => ({ isContextLost: () => false }),
		getRenderTarget: () => null,
		info: { programs },
		render: () => log.push("draw"),
		setRenderTarget: () => undefined,
		state: { buffers: { depth: { getReversed: () => false } } },
		toneMapping: THREE.NoToneMapping as THREE.ToneMapping,
		xr: { enabled: false },
	};
	return { log, renderer };
}

describe("modelStage", () => {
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

	test("draws the reflection once its shaders are ready", async () => {
		const { log, renderer } = device();
		const model = new THREE.Mesh(new THREE.BoxGeometry(2, 4, 1));
		model.position.set(5, 5, 5);
		const stage = await modelStage(
			{ RoomEnvironment, THREE } as unknown as StageKit,
			renderer as unknown as THREE.WebGLRenderer,
			model
		);
		expect(log.indexOf("draw")).toBe(log.indexOf("use") + 1);
		expect(log.lastIndexOf("compile")).toBeLessThan(log.indexOf("use"));
		expect(renderer.toneMapping).toBe(THREE.NeutralToneMapping);
		// The model stands in the middle, in front of the camera.
		expect(model.position.toArray()).toEqual([0, 0, 0]);
		expect(stage.camera.position.z).toBeGreaterThan(2);

		let freed = false;
		const light = stage.scene.environment;
		light?.addEventListener("dispose", () => {
			freed = true;
		});
		stage.end();
		expect(freed).toBe(true);
	});
});
