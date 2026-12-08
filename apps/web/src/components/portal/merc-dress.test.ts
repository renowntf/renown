import { describe, expect, test } from "bun:test";
import * as THREE from "three";

import { showBodygroups } from "./merc-bodygroups";
import { putOn, tfModelUrl } from "./merc-dress";
import type { MercDress } from "./merc-outfit";

/** A class model as pipeline.py writes it: a head bone, and each body group
 * part naming its group and choice. */
function merc(...parts: [group: string, choice: number][]) {
	const root = new THREE.Group();
	const head = new THREE.Bone();
	head.name = "bip_head";
	root.add(head);
	const made = parts.map(([group, choice]) => {
		const part = new THREE.Object3D();
		part.name = `${group}/${choice}`;
		part.userData = { bodygroup: group, choice };
		root.add(part);
		return part;
	});
	showBodygroups(root);
	return { made, root };
}

const shown = (parts: THREE.Object3D[]) =>
	parts.filter((part) => part.visible).map((part) => part.name);

/** An item GLB's scene: one skinned mesh on its own head bone. */
function itemScene() {
	const scene = new THREE.Group();
	const bone = new THREE.Bone();
	bone.name = "bip_head";
	scene.add(bone);
	const geometry = new THREE.BufferGeometry();
	geometry.setAttribute(
		"position",
		new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0], 3)
	);
	geometry.setAttribute(
		"skinIndex",
		new THREE.Uint16BufferAttribute(new Array(12).fill(0), 4)
	);
	geometry.setAttribute(
		"skinWeight",
		new THREE.Float32BufferAttribute([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0], 4)
	);
	const mesh = new THREE.SkinnedMesh(
		geometry,
		new THREE.MeshStandardMaterial()
	);
	mesh.bind(new THREE.Skeleton([bone]));
	scene.add(mesh);
	return { scene };
}

/** A loader whose answers the test settles: each model loads, fails, or
 * waits until told. */
function loader(models: Record<string, "load" | "fail" | "wait">) {
	const waiting = new Map<string, { ok: () => void; fail: () => void }>();
	const load = (url: string) => {
		const name = Object.keys(models).find((model) => tfModelUrl(model) === url);
		const how = name ? models[name] : "fail";
		if (how === "load") {
			return Promise.resolve(itemScene());
		}
		if (how === "fail") {
			return Promise.reject(new Error("404"));
		}
		return new Promise<{ scene: THREE.Object3D }>((resolve, reject) => {
			waiting.set(name as string, {
				fail: () => reject(new Error("404")),
				ok: () => resolve(itemScene()),
			});
		});
	};
	return { load, waiting };
}

function dress(
	parts: [model: string, groups: Record<string, number>][],
	bodyOnly: Record<string, number> = {}
): MercDress {
	return {
		bodyOnly,
		parts: parts.map(([model, groups]) => ({ groups, key: model, model })),
	};
}

const itemsOn = (root: THREE.Object3D) =>
	root.children.filter((child) => child.userData.rnItem).length;

describe("putOn: body groups only for models that are on", () => {
	test("a hat whose model fails to load leaves the hair on", async () => {
		const soldier = merc(["soldier", 0], ["hat", 0]);
		const { load } = loader({ helm: "fail" });
		await putOn(THREE, load, soldier.root, dress([["helm", { hat: 1 }]]));
		expect(shown(soldier.made)).toEqual(["soldier/0", "hat/0"]);
		expect(itemsOn(soldier.root)).toBe(0);
	});

	test("a mask whose model fails to load leaves the head on", async () => {
		const pyro = merc(["pyro", 0], ["head", 0], ["hat", 0]);
		const { load } = loader({ cap: "load", mask: "fail" });
		await putOn(
			THREE,
			load,
			pyro.root,
			dress([
				["mask", { hat: 1, head: 1 }],
				["cap", { hat: 1 }],
			])
		);
		// The cap is on and hides the hat group; the head stays.
		expect(shown(pyro.made)).toEqual(["pyro/0", "head/0"]);
		expect(itemsOn(pyro.root)).toBe(1);
	});

	test("undress takes the groups off with the models", async () => {
		const soldier = merc(["soldier", 0], ["hat", 0]);
		const { load } = loader({ helm: "load" });
		const worn = await putOn(
			THREE,
			load,
			soldier.root,
			dress([["helm", { hat: 1 }]])
		);
		expect(shown(soldier.made)).toEqual(["soldier/0"]);
		worn.undress();
		expect(shown(soldier.made)).toEqual(["soldier/0", "hat/0"]);
		expect(itemsOn(soldier.root)).toBe(0);
		worn.undress();
		expect(shown(soldier.made)).toEqual(["soldier/0", "hat/0"]);
	});

	test("two items hide one group: undressing one keeps it hidden", async () => {
		const pyro = merc(["pyro", 0], ["head", 0], ["hat", 0]);
		const { load } = loader({ cap: "load", mask: "load" });
		const mask = await putOn(
			THREE,
			load,
			pyro.root,
			dress([["mask", { hat: 1, head: 1 }]])
		);
		const cap = await putOn(THREE, load, pyro.root, dress([["cap", { hat: 1 }]]));
		expect(shown(pyro.made)).toEqual(["pyro/0"]);
		mask.undress();
		expect(shown(pyro.made)).toEqual(["pyro/0", "head/0"]);
		cap.undress();
		expect(shown(pyro.made)).toEqual(["pyro/0", "head/0", "hat/0"]);
	});

	test("an item with no model (the Gunslinger) switches its group at once", async () => {
		const engineer = merc(["rightarm", 0], ["rightarm", 1]);
		const { load } = loader({});
		const worn = await putOn(
			THREE,
			load,
			engineer.root,
			dress([], { rightarm: 1 })
		);
		expect(shown(engineer.made)).toEqual(["rightarm/1"]);
		worn.undress();
		expect(shown(engineer.made)).toEqual(["rightarm/0"]);
	});
});

describe("putOn: an item swapped while it still loads", () => {
	test("a slow hat that fails after the swap leaves nothing behind", async () => {
		const soldier = merc(["soldier", 0], ["hat", 0], ["grenades", 0]);
		const { load, waiting } = loader({ helm: "wait", pouch: "load" });
		const first = putOn(THREE, load, soldier.root, dress([["helm", { hat: 1 }]]));
		const second = await putOn(
			THREE,
			load,
			soldier.root,
			dress([["pouch", { grenades: 1 }]])
		);
		waiting.get("helm")?.fail();
		(await first).undress();
		expect(shown(soldier.made)).toEqual(["soldier/0", "hat/0"]);
		second.undress();
		expect(shown(soldier.made)).toEqual(["soldier/0", "hat/0", "grenades/0"]);
	});

	test("a slow hat that loads after the swap goes when the old dress is undressed", async () => {
		const soldier = merc(["soldier", 0], ["hat", 0], ["grenades", 0]);
		const { load, waiting } = loader({ helm: "wait", pouch: "load" });
		const first = putOn(THREE, load, soldier.root, dress([["helm", { hat: 1 }]]));
		const second = await putOn(
			THREE,
			load,
			soldier.root,
			dress([["pouch", { grenades: 1 }]])
		);
		expect(shown(soldier.made)).toEqual(["soldier/0", "hat/0"]);
		waiting.get("helm")?.ok();
		const old = await first;
		expect(shown(soldier.made)).toEqual(["soldier/0"]);
		old.undress();
		// Only the new dress is left: its pouch still hides the grenades.
		expect(shown(soldier.made)).toEqual(["soldier/0", "hat/0"]);
		expect(itemsOn(soldier.root)).toBe(1);
		second.undress();
		expect(itemsOn(soldier.root)).toBe(0);
	});
});
