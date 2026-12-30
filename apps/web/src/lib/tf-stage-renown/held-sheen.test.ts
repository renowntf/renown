// The sheen on the weapon in a merc's hands (held-sheen.ts): which sheen the
// held weapon has, that only that weapon gets it, and that it lies along the
// gun whatever way the model was built.

import { describe, expect, test } from "bun:test";
import type { TfClassLoadout, TfWornItem } from "@renown/game-data";
import * as THREE from "three";

import { HELD_MARK } from "../tf-stage/dress";
import type { ClassCatalog } from "./catalog";
import { gunFrame, heldSheen, sheenTint, wearHeldSheen } from "./held-sheen";

const catalog: ClassCatalog = {
	class: "scout",
	items: {
		"13": { m: "weapons/scattergun", n: "Scattergun", s: "primary" },
		"23": { m: "weapons/pistol", n: "Pistol", s: "secondary" },
	},
	stock: { primary: 13, secondary: 23 },
	v: 1,
};

const gun = (extra: Partial<TfWornItem> = {}): TfWornItem => ({
	defindex: 13,
	position: "primary",
	quality: 6,
	...extra,
});

/** A box skinned to `bone`, as putOn leaves an item on the merc. */
function skinned(bone: string, size: [number, number, number], held: boolean) {
	const geometry = new THREE.BoxGeometry(...size);
	const count = geometry.getAttribute("position").count;
	geometry.setAttribute(
		"skinIndex",
		new THREE.Uint16BufferAttribute(new Uint16Array(count * 4), 4)
	);
	geometry.setAttribute(
		"skinWeight",
		new THREE.Float32BufferAttribute(
			Array.from({ length: count * 4 }, (_, at) => (at % 4 === 0 ? 1 : 0)),
			4
		)
	);
	const mesh = new THREE.SkinnedMesh(
		geometry,
		new THREE.MeshStandardMaterial()
	);
	const joint = new THREE.Bone();
	joint.name = bone;
	mesh.add(joint);
	mesh.bind(new THREE.Skeleton([joint]));
	mesh.userData[HELD_MARK] = held;
	return mesh;
}

/** The program key a material asks for: a sheen gives it one of its own. */
const keyOf = (mesh: THREE.SkinnedMesh) =>
	(mesh.material as THREE.MeshStandardMaterial).customProgramCacheKey();

describe("which sheen the held weapon has", () => {
	const sheenOf = (loadout: TfClassLoadout, held: string | undefined) =>
		heldSheen(catalog, loadout, held);

	test("a Renown sheen put on it", () => {
		expect(sheenOf([gun({ renownSheen: 4 })], "primary")).toBe(4);
	});

	test("the sheen of its own TF2 kit, from Specialized up", () => {
		expect(sheenOf([gun({ killstreak: 1, sheen: 2 })], "primary")).toBe(
			undefined
		);
		expect(sheenOf([gun({ killstreak: 2, sheen: 2 })], "primary")).toBe(2);
		expect(sheenOf([gun({ killstreak: 3, sheen: 6 })], "primary")).toBe(6);
	});

	test("not the sheen of a weapon in the pack", () => {
		const pistol: TfWornItem = {
			defindex: 23,
			position: "secondary",
			quality: 6,
			renownSheen: 3,
		};
		expect(sheenOf([gun(), pistol], "primary")).toBe(undefined);
		expect(sheenOf([gun(), pistol], "secondary")).toBe(3);
		expect(sheenOf([gun({ renownSheen: 1 })], undefined)).toBe(undefined);
	});
});

test("Team Shine is RED's light, and an unknown number has none", () => {
	expect(sheenTint(1)).toStartWith("#");
	expect(sheenTint(4)).toStartWith("#");
	expect(sheenTint(99)).toBe(undefined);
	expect(sheenTint(undefined)).toBe(undefined);
});

test("the gun's longest side runs along x, one unit long", () => {
	const mesh = skinned("weapon_bone", [2, 4, 40], true);
	mesh.geometry.translate(5, 0, 100);
	const toBone = new THREE.Matrix4();
	const frame = gunFrame(THREE, [{ mesh, toBone }]);
	const at = (x: number, y: number, z: number) =>
		new THREE.Vector3(x, y, z).applyMatrix4(frame ?? new THREE.Matrix4());
	expect(at(5, 0, 80).x).toBeCloseTo(-0.5);
	expect(at(5, 0, 120).x).toBeCloseTo(0.5);
	expect(at(5, 2, 100).y).toBeCloseTo(0.05);
	expect(at(5, 0, 100).length()).toBeCloseTo(0);
	expect(gunFrame(THREE, [])).toBeNull();
});

describe("putting it on", () => {
	const merc = () => {
		const root = new THREE.Group();
		const held = skinned("weapon_bone", [2, 4, 40], true);
		const hat = skinned("bip_head", [4, 4, 4], false);
		root.add(held, hat);
		return { hat, held, root };
	};

	test("only the held weapon takes it", () => {
		const { hat, held, root } = merc();
		const plain = keyOf(hat);
		expect(wearHeldSheen(THREE, root, 4, false)).toBe(true);
		expect(keyOf(held)).toContain("renown-sheen");
		expect(keyOf(hat)).toBe(plain);
		expect(hat.onBeforeRender).toBe(THREE.Object3D.prototype.onBeforeRender);
		expect(held.onBeforeRender).not.toBe(
			THREE.Object3D.prototype.onBeforeRender
		);
	});

	test("it stands still with reduced motion", () => {
		const { held, root } = merc();
		expect(wearHeldSheen(THREE, root, 4, true)).toBe(true);
		expect(keyOf(held)).toContain("renown-sheen");
		expect(held.onBeforeRender).toBe(THREE.Object3D.prototype.onBeforeRender);
	});

	test("no sheen, or empty hands, changes nothing", () => {
		const { held, root } = merc();
		const plain = keyOf(held);
		expect(wearHeldSheen(THREE, root, undefined, false)).toBe(false);
		expect(keyOf(held)).toBe(plain);
		expect(wearHeldSheen(THREE, new THREE.Group(), 4, false)).toBe(false);
	});
});
