// The Unusual effect on the merc: which effects his hats have, where his
// head is for TF2, and every case that shows nothing: an effect the site
// cannot play, files that do not load, reduced motion, a slow phone, a stage
// nobody sees.

import { afterAll, beforeEach, describe, expect, spyOn, test } from "bun:test";
import type { TfWornItem } from "@renown/game-data";
import * as THREE from "three";

import { setLowPerfChoice } from "@/lib/low-perf/store";

import type { ClassCatalog } from "../catalog";
import { burst, effect, living, system } from "./test-kit";
import { headPoint, wearEffects, wornEffects } from "./wear";

const READY = 13;
const NOT_READY = 6;
const NO_PICTURE = 14;
const UNKNOWN = 15;

const flame = system({
	draw: [{ blend: "add", kind: "sprite", sprite: "flame" }],
	emitters: [burst(3)],
	initializers: [living(60)],
});
const FILES: Record<string, unknown> = {
	"13.json": { ...effect(flame), sprites: { flame: {} } },
	"14.json": { ...effect(flame), sprites: { broken: {} } },
	"15.json": {
		...effect({ ...flame, operators: [{ op: "Something New" }] }),
		sprites: { flame: {} },
	},
	"index.json": { ready: [READY, NO_PICTURE, UNKNOWN] },
};

const asked: string[] = [];
const net = spyOn(globalThis, "fetch").mockImplementation(((
	input: string | URL | Request
) => {
	const file = String(input).split("/").at(-1) ?? "";
	asked.push(file);
	const body = FILES[file];
	return Promise.resolve(
		body === undefined
			? new Response("", { status: 404 })
			: Response.json(body)
	);
}) as typeof fetch);
const clock = spyOn(performance, "now");
const warned = spyOn(console, "warn").mockImplementation(() => undefined);

beforeEach(() => {
	asked.length = 0;
	warned.mockClear();
	clock.mockReturnValue(1000);
});
afterAll(() => {
	net.mockRestore();
	clock.mockRestore();
	warned.mockRestore();
});

let freed = 0;
class Textures {
	loadAsync(url: string): Promise<THREE.Texture> {
		if (url.includes("broken")) {
			return Promise.reject(new Error(url));
		}
		const texture = new THREE.Texture();
		texture.addEventListener("dispose", () => {
			freed += 1;
		});
		return Promise.resolve(texture);
	}
}
const KIT = { ...THREE, TextureLoader: Textures } as unknown as typeof THREE;

/** A merc on a stage: his head 2 units up, an inch 0.025 units long. */
function onStage() {
	const scene = new THREE.Scene();
	const head = new THREE.Bone();
	head.position.set(0, 2, 0);
	head.scale.setScalar(0.025);
	scene.add(head);
	let released = 0;
	const merc = {
		head: head as THREE.Object3D | null,
		release: () => {
			released += 1;
		},
	};
	const meshes = () => {
		const found: THREE.Mesh[] = [];
		scene.traverse((object) => {
			if (object instanceof THREE.Mesh) {
				found.push(object);
			}
		});
		return found;
	};
	return { head, merc, meshes, released: () => released, scene };
}

const shownIn = (mesh: THREE.Mesh | undefined) =>
	(mesh?.geometry as THREE.InstancedBufferGeometry | undefined)?.instanceCount;

/** What three does with a mesh it draws. */
function drawn(mesh: THREE.Mesh | undefined, scene: THREE.Scene) {
	const camera = new THREE.PerspectiveCamera();
	mesh?.onBeforeRender(
		null as never,
		scene,
		camera,
		mesh.geometry,
		mesh.material as THREE.Material,
		null as never
	);
}

describe("the effects a loadout has", () => {
	const catalog: ClassCatalog = {
		class: "soldier",
		items: {
			"13": { m: "weapons/launcher", n: "Launcher", s: "primary" },
			"98": { m: "hats/pot", n: "Pot", s: "cosmetic" },
			"99": { m: "hats/helmet", n: "Helmet", s: "cosmetic" },
		},
		stock: { primary: 13 },
		v: 1,
	};
	const worn = (defindex: number, more: Partial<TfWornItem>): TfWornItem => ({
		defindex,
		position: "head",
		quality: 5,
		...more,
	});

	test("a hat's effect, each once", () => {
		expect(
			wornEffects(catalog, [
				worn(98, { effect: 13 }),
				worn(99, { effect: 13, position: "misc" }),
			])
		).toEqual([13]);
	});

	test("not a weapon's, an unknown item's or a plain hat's", () => {
		expect(
			wornEffects(catalog, [
				worn(13, { effect: 701, position: "primary" }),
				worn(4242, { effect: 14 }),
				worn(98, {}),
			])
		).toEqual([]);
	});
});

test("the head bone is a point in inches with z up", () => {
	const world = new THREE.Matrix4().compose(
		new THREE.Vector3(1, 2, 3),
		new THREE.Quaternion(),
		new THREE.Vector3(0.5, 0.5, 0.5)
	);
	const { inch, point } = headPoint(world);
	expect(inch).toBeCloseTo(0.5);
	expect([point.at.x, point.at.y, point.at.z]).toEqual([2, -6, 4]);
	expect(point.forward.x).toBeCloseTo(1);
	expect(point.left.z).toBeCloseTo(1);
	expect(point.up.y).toBeCloseTo(-1);
});

describe("on the merc", () => {
	test("it is there as if he had worn it all along", async () => {
		const { merc, meshes, scene } = onStage();
		await wearEffects(KIT, merc, [READY], false);
		const [mesh] = meshes();
		expect(shownIn(mesh)).toBe(0);
		scene.updateMatrixWorld();
		expect(shownIn(mesh)).toBe(3);
		expect(mesh?.geometry.getAttribute("iAt").getY(0)).toBeCloseTo(2);
	});

	test("it only follows him while somebody sees it", async () => {
		const { head, merc, meshes, scene } = onStage();
		await wearEffects(KIT, merc, [READY], false);
		const [mesh] = meshes();
		const placed = () => {
			const before = mesh?.geometry.getAttribute("iAt") as
				| THREE.InstancedBufferAttribute
				| undefined;
			return before?.version ?? 0;
		};
		scene.updateMatrixWorld();
		const first = placed();
		clock.mockReturnValue(1100);
		head.position.x = 0.1;
		scene.updateMatrixWorld();
		expect(placed()).toBe(first);
		drawn(mesh, scene);
		scene.updateMatrixWorld();
		expect(placed()).toBe(first + 1);
	});

	test("it goes when he goes, with its textures", async () => {
		const { merc, meshes, released } = onStage();
		await wearEffects(KIT, merc, [READY], false);
		const before = freed;
		merc.release();
		expect(released()).toBe(1);
		expect(meshes()).toEqual([]);
		expect(freed).toBe(before + 1);
	});

	test("a merc who left before the files came gets none", async () => {
		const { merc, meshes } = onStage();
		const coming = wearEffects(KIT, merc, [READY], false);
		merc.release();
		await coming;
		expect(meshes()).toEqual([]);
	});
});

describe("nothing at all is shown", () => {
	const nothing = async (effects: number[], still = false, head = true) => {
		const { merc, meshes } = onStage();
		if (!head) {
			merc.head = null;
		}
		await wearEffects(KIT, merc, effects, still);
		expect(meshes()).toEqual([]);
	};

	test("for an effect that is not ready, and its file is not asked", async () => {
		await nothing([NOT_READY]);
		expect(asked).not.toContain("6.json");
	});

	test("when a texture does not load", async () => {
		await nothing([NO_PICTURE]);
	});

	test("when the player does not know an operator", async () => {
		await nothing([UNKNOWN]);
		expect(warned).toHaveBeenCalled();
	});

	test("with reduced motion, or without a head", async () => {
		await nothing([READY], true);
		await nothing([READY], false, false);
		expect(asked).toEqual([]);
	});

	test("in low performance mode, also when it comes on later", async () => {
		const { merc, meshes, scene } = onStage();
		await wearEffects(KIT, merc, [READY], false);
		expect(meshes()).toHaveLength(1);
		const kept = new Map<string, string>();
		const view = {
			addEventListener: () => undefined,
			localStorage: {
				getItem: (key: string) => kept.get(key) ?? null,
				removeItem: (key: string) => kept.delete(key),
				setItem: (key: string, value: string) => kept.set(key, value),
			},
		};
		const had = Object.getOwnPropertyDescriptor(globalThis, "window");
		Object.defineProperty(globalThis, "window", {
			configurable: true,
			value: view,
		});
		try {
			setLowPerfChoice("on");
			scene.updateMatrixWorld();
			expect(meshes()).toEqual([]);
			await nothing([READY]);
		} finally {
			setLowPerfChoice("off");
			if (had) {
				Object.defineProperty(globalThis, "window", had);
			} else {
				Reflect.deleteProperty(globalThis, "window");
			}
		}
	});
});
