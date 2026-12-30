import { describe, expect, test } from "bun:test";
import {
	Group,
	Mesh,
	MeshBasicMaterial,
	OrthographicCamera,
	Scene,
	Texture,
} from "three";

import {
	type PageTurns,
	SHADERS_MS,
	type WarmRenderer,
	warmUp,
} from "./stage-warm-up";

/** A device whose every step takes `cost` ms, which has the shaders compiled
 * `compiling` ms after they were asked for, and is behind with all it was
 * given for `behind` ms. It writes down what it did, with a "|" for each
 * frame the page got. */
function device({ behind = 0, compiling = 0, cost = 0, programs = 2 } = {}) {
	let now = 0;
	const log: string[] = [];
	const list: { getUniforms: () => unknown; isReady: () => boolean }[] = [];
	const renderer: WarmRenderer = {
		compile: () => {
			log.push("compile");
			now += cost;
			const ready = now + compiling;
			for (let index = 0; index < programs; index += 1) {
				list.push({
					getUniforms: () => {
						log.push("use");
						now += cost;
					},
					isReady: () => now >= ready,
				});
			}
			return new Set();
		},
		getContext: () =>
			({
				deleteSync: () => undefined,
				fenceSync: () => ({}),
				flush: () => undefined,
				getSyncParameter: () => (now >= behind ? 1 : 0),
				SIGNALED: 1,
			}) as unknown as WebGL2RenderingContext,
		info: { programs: list },
		initTexture: () => {
			log.push("texture");
			now += cost;
		},
	};
	const turns: PageTurns = {
		next: () => {
			log.push("|");
			now += 16;
			return Promise.resolve();
		},
		now: () => now,
	};
	return {
		list,
		log,
		/** Warms up one model wearing two textures. */
		warm: (stale = () => false) => {
			const map = new Texture();
			const root = new Group().add(
				new Mesh(undefined, new MeshBasicMaterial({ map })),
				new Mesh(undefined, [
					new MeshBasicMaterial({ map }),
					new MeshBasicMaterial({ map: new Texture() }),
				])
			);
			return warmUp({
				camera: new OrthographicCamera(),
				renderer,
				roots: [root],
				scene: new Scene(),
				stale,
				turns,
			});
		},
	};
}

describe("warmUp", () => {
	test("gives the page a frame between slow steps", async () => {
		const slow = device({ cost: 100 });
		await slow.warm();
		expect(slow.log.join(" ")).toBe(
			"| texture | texture | compile | use | use |"
		);
	});

	test("does quick steps in one turn", async () => {
		const quick = device();
		await quick.warm();
		expect(quick.log.join(" ")).toBe("| texture texture compile | use use |");
	});

	test("waits for the device before it uses a shader", async () => {
		const busy = device({ compiling: 40 });
		await busy.warm();
		expect(busy.log.join(" ")).toBe(
			"| texture texture compile | | | use use |"
		);
	});

	test("waits for a device that is behind with its work", async () => {
		const late = device({ behind: 60 });
		await late.warm();
		expect(late.log.join(" ")).toBe(
			"| texture texture compile | | | use use |"
		);
	});

	test("stops waiting for shaders that never come", async () => {
		const stuck = device({ compiling: Number.POSITIVE_INFINITY });
		await stuck.warm();
		const frames = stuck.log.filter((entry) => entry === "|").length;
		expect(frames).toBeLessThan(SHADERS_MS / 16 + 5);
		expect(stuck.log).toContain("use");
	});

	test("stops when the models are no longer wanted", async () => {
		const left = device({ cost: 100 });
		await left.warm(() => left.log.includes("compile"));
		expect(left.log).not.toContain("use");
	});

	test("skips a shader that was freed meanwhile", async () => {
		const freed = device({ cost: 100 });
		await freed.warm(() => {
			if (freed.log.includes("use")) {
				freed.list.length = 0;
			}
			return false;
		});
		expect(freed.log.filter((entry) => entry === "use")).toHaveLength(1);
	});

	test("uses each shader for the first time once", async () => {
		const twice = device({ programs: 0 });
		twice.list.push({
			getUniforms: () => twice.log.push("use"),
			isReady: () => true,
		});
		await twice.warm();
		await twice.warm();
		expect(twice.log.filter((entry) => entry === "use")).toHaveLength(1);
	});

	test("lets the stage draw when the device refuses", async () => {
		const lost = device();
		lost.list.push({
			getUniforms: () => {
				throw new Error("context lost");
			},
			isReady: () => true,
		});
		await expect(lost.warm()).resolves.toBeUndefined();
	});
});
