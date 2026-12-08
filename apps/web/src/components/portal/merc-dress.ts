// Dresses a 3D merc in a TF2 loadout: the hats, miscs and weapons a player
// wears in TF2, each loaded from its own small GLB and bound to the merc's own
// skeleton the way TF2 bonemerges items, so they follow the idle animation.
//
// The item catalog (tools/tf-items.ts) says, per class and definition index,
// the item's name, slot, model, backpack icon and which of the merc's body
// groups it switches (a hat hides the hat hair, the Gunslinger swaps the
// Engineer's right arm, boxing gloves hide the Heavy's hands).
// tools/tf-loadout/pipeline.py turns the models into the GLBs.

import type { TfClassId, TfClassLoadout, TfWornItem } from "@renown/game-data";

import { showBodygroups } from "./merc-bodygroups";

type Three = typeof import("three");
type Object3D = import("three").Object3D;

export const TF_ASSET_URL = "/assets/renown/tf";

/** One catalog entry, as tools/tf-items.ts writes it. */
export interface TfCatalogEntry {
	/** Name, as TF2 shows it. */
	n: string;
	/** primary, secondary, melee, pda, pda2, building, or cosmetic. */
	s: string;
	m?: string;
	i?: string;
	b?: Record<string, number>;
	w?: 1;
	x?: string;
	st?: Record<string, { m?: string; b?: Record<string, number> }>;
}

export interface TfClassCatalog {
	class: string;
	items: Record<string, TfCatalogEntry>;
	stock: Partial<Record<string, number>>;
	v: number;
}

const catalogs = new Map<string, Promise<TfClassCatalog>>();

/** The class's item catalog, fetched once a page. */
export function tfCatalog(classId: TfClassId): Promise<TfClassCatalog> {
	let hit = catalogs.get(classId);
	if (!hit) {
		hit = fetch(`${TF_ASSET_URL}/items-${classId}.json`).then((answer) => {
			if (!answer.ok) {
				throw new Error(`catalog ${answer.status}`);
			}
			return answer.json() as Promise<TfClassCatalog>;
		});
		hit.catch(() => catalogs.delete(classId));
		catalogs.set(classId, hit);
	}
	return hit;
}

export function tfIconUrl(icon: string | undefined): string | undefined {
	return icon ? `${TF_ASSET_URL}/icons/${icon}.webp` : undefined;
}

export function tfModelUrl(model: string): string {
	return `${TF_ASSET_URL}/models/${model}.glb`;
}

/** What the stage loads for one loadout: models, and body group choices. */
export interface MercDress {
	/** The slot of the weapon in the merc's hands, for its stand pose. */
	held?: string;
	/** Body groups the items switch, by name, to the choice to show (TF2's
	 * bodygroup value). A group not named shows its choice 0. */
	groups: Record<string, number>;
	parts: { model: string; paint?: number; key: string }[];
}

/** One stand pose: each bone's local [qx, qy, qz, qw, px, py, pz]. */
export type MercStance = Record<string, number[]>;

const stances = new Map<string, Promise<Record<string, MercStance>>>();

/** The class's TF2 stand poses (stand_PRIMARY and so on), fetched once.
 * Demoman's primary pose is TF2's with the left arm re-posed, so the hand
 * holds the launcher's fore-end: tools/tf-loadout/stance_grip.py. */
export function tfStances(
	classId: string
): Promise<Record<string, MercStance>> {
	let hit = stances.get(classId);
	if (!hit) {
		hit = fetch(`/assets/renown/stances/${classId}.json`).then((answer) => {
			if (!answer.ok) {
				throw new Error(`stances ${answer.status}`);
			}
			return answer.json() as Promise<Record<string, MercStance>>;
		});
		hit.catch(() => stances.delete(classId));
		stances.set(classId, hit);
	}
	return hit;
}

/** The stand pose for the held weapon's slot, or the nearest one there is. */
export function stanceFor(
	all: Record<string, MercStance>,
	held: string | undefined
): MercStance | undefined {
	for (const slot of [held, "primary", "secondary", "melee"]) {
		if (slot && all[slot]) {
			return all[slot];
		}
	}
	return Object.values(all)[0];
}

/**
 * Poses the merc in a TF2 stand pose: every bone of the pose takes its
 * rotation and position. Answers the bones it moved, posed, for a breathing
 * loop to start from.
 */
export function applyStance(merc: Object3D, stance: MercStance) {
	const moved: { bone: Object3D; base: import("three").Quaternion }[] = [];
	const seen = new Set<string>();
	merc.traverse((child) => {
		const bone = child as import("three").Bone;
		const key = stance[bone.name];
		if (!(bone.isBone && key) || seen.has(bone.name)) {
			return;
		}
		seen.add(bone.name);
		const [qx, qy, qz, qw, px, py, pz] = key as [
			number,
			number,
			number,
			number,
			number,
			number,
			number,
		];
		bone.quaternion.set(qx, qy, qz, qw).normalize();
		if (Number.isFinite(px) && !(px === 0 && py === 0 && pz === 0)) {
			bone.position.set(px, py, pz);
		}
		moved.push({ base: bone.quaternion.clone(), bone });
	});
	merc.updateMatrixWorld(true);
	return moved;
}

const WEAPON_ORDER = ["primary", "secondary", "melee"] as const;

/** The worn item's catalog entry, with its style laid over. */
export function wornEntry(
	catalog: TfClassCatalog,
	item: TfWornItem
): TfCatalogEntry | undefined {
	const entry = catalog.items[String(item.defindex)];
	if (!entry) {
		return;
	}
	const style = item.style === undefined ? undefined : entry.st?.[item.style];
	if (!style) {
		return entry;
	}
	return {
		...entry,
		b: { ...entry.b, ...style.b },
		m: style.m ?? entry.m,
	};
}

/**
 * The models to put on the merc for a class loadout. The merc holds one
 * weapon, as in TF2's loadout preview: the primary, or the first weapon that
 * is held rather than worn. Worn weapons (boots, shields, backpacks) and
 * every cosmetic go on too. Empty weapon slots fall back to stock.
 */
export function dressFor(
	catalog: TfClassCatalog,
	loadout: TfClassLoadout
): MercDress {
	const groups: Record<string, number> = {};
	const parts: MercDress["parts"] = [];
	const choose = (entry: TfCatalogEntry, only?: string) => {
		for (const [group, value] of Object.entries(entry.b ?? {})) {
			if (value > 0 && (!only || group === only)) {
				groups[group] = Math.max(groups[group] ?? 0, value);
			}
		}
	};
	const add = (entry: TfCatalogEntry, key: string, paint?: number) => {
		choose(entry);
		if (entry.m) {
			parts.push({ key, model: entry.m, paint });
		}
		if (entry.x) {
			parts.push({ key: `${key}:x`, model: entry.x, paint });
		}
	};

	let held: string | undefined;
	for (const slot of WEAPON_ORDER) {
		const worn = loadout.find((item) => {
			const entry = catalog.items[String(item.defindex)];
			return entry ? entry.s === slot : item.position === slot;
		});
		const defindex = worn?.defindex ?? catalog.stock[slot];
		if (defindex === undefined) {
			continue;
		}
		const entry = worn
			? wornEntry(catalog, worn)
			: catalog.items[String(defindex)];
		if (!entry) {
			continue;
		}
		if (entry.w) {
			add(entry, `${slot}:${defindex}`, worn?.paint);
		} else if (held) {
			// A weapon left in the pack switches nothing, bar the Gunslinger:
			// it is the Engineer's hand whatever he holds.
			choose(entry, "rightarm");
		} else {
			held = slot;
			add(entry, `${slot}:${defindex}`, worn?.paint);
		}
	}
	for (const item of loadout) {
		const entry = wornEntry(catalog, item);
		if (entry?.s === "cosmetic") {
			add(entry, `${item.position}:${item.defindex}`, item.paint);
		}
	}
	return { groups, held, parts };
}

// ---------- Putting it on ----------

/**
 * TF2 paints an item by its texture's alpha: where alpha is high the colour
 * is multiplied by the paint, elsewhere it is left alone. Unpainted, the
 * material's own tint is used. See convert_items.py for rn_tint and rn_mask.
 */
function paintMaterials(THREE: Three, root: Object3D, paint?: number) {
	root.traverse((child) => {
		const mesh = child as import("three").Mesh;
		if (!mesh.isMesh) {
			return;
		}
		mesh.frustumCulled = false;
		const list = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
		for (const material of list) {
			const standard = material as import("three").MeshStandardMaterial;
			const extras = standard.userData ?? {};
			if (extras.rn_mask) {
				const own =
					typeof extras.rn_tint === "string"
						? Number.parseInt(extras.rn_tint.slice(1), 16)
						: 0xff_ff_ff;
				const tint = new THREE.Color(paint ?? own);
				standard.transparent = false;
				standard.alphaTest = 0;
				standard.depthWrite = true;
				standard.onBeforeCompile = (shader) => {
					shader.uniforms.rnTint = { value: tint };
					shader.fragmentShader = `uniform vec3 rnTint;\n${shader.fragmentShader.replace(
						"#include <map_fragment>",
						`#ifdef USE_MAP
	vec4 rnTexel = texture2D( map, vMapUv );
	diffuseColor.rgb *= mix( rnTexel.rgb, rnTexel.rgb * rnTint, rnTexel.a );
#endif`
					)}`;
				};
				standard.customProgramCacheKey = () => `rn-tint-${tint.getHexString()}`;
				standard.needsUpdate = true;
			} else if (extras.rn_alpha === "test") {
				standard.transparent = false;
				standard.alphaTest = 0.5;
				standard.needsUpdate = true;
			} else if (extras.rn_alpha !== "blend") {
				standard.transparent = false;
			}
			if (typeof extras.rn_tint === "string" && !extras.rn_mask) {
				standard.color.multiply(new THREE.Color(extras.rn_tint));
			}
		}
	});
}

const REST_KEY = "rnRestPose";

/**
 * Notes the merc's reference skeleton: where each bone sits in the model
 * before any animation plays. Call it right after the model loads, before
 * the idle starts; putOn binds items to this pose.
 */
export function noteRestPose(THREE: Three, merc: Object3D) {
	merc.updateMatrixWorld(true);
	const toModel = merc.matrixWorld.clone().invert();
	const bones = new Map<string, import("three").Bone>();
	const inverses = new Map<string, import("three").Matrix4>();
	merc.traverse((child) => {
		const bone = child as import("three").Bone;
		if (bone.isBone && !bones.has(bone.name)) {
			bones.set(bone.name, bone);
			inverses.set(
				bone.name,
				new THREE.Matrix4().multiplyMatrices(toModel, bone.matrixWorld).invert()
			);
		}
	});
	merc.userData[REST_KEY] = { bones, inverses };
}

function mercBindPose(THREE: Three, merc: Object3D) {
	if (!merc.userData[REST_KEY]) {
		noteRestPose(THREE, merc);
	}
	return merc.userData[REST_KEY] as {
		bones: Map<string, import("three").Bone>;
		inverses: Map<string, import("three").Matrix4>;
	};
}

/** The merc's bones an item follows: the body, and the hand-held weapon's
 * root. Other bones of the same name (the stock weapon's own parts, such as
 * weapon_bone_1) belong to another model, so an item's do not follow them. */
function followsMerc(name: string): boolean {
	return (
		name.startsWith("bip_") ||
		name === "weapon_bone" ||
		name === "weapon_bone_L"
	);
}

/**
 * Binds every skinned mesh of an item to the merc's bones of the same name,
 * the way TF2 bonemerges. Each vertex sits on the item's own bone by the
 * item's rest pose, and the merc's bone of that name carries it. A bone the
 * merc lacks, such as a jiggle bone or a gun's moving part, rides along with
 * the nearest bone above it that the merc has.
 */
function bonemerge(
	THREE: Three,
	merc: Object3D,
	pose: ReturnType<typeof mercBindPose>,
	item: Object3D
) {
	item.updateMatrixWorld(true);
	const skinned: import("three").SkinnedMesh[] = [];
	item.traverse((child) => {
		const mesh = child as import("three").SkinnedMesh;
		if (mesh.isSkinnedMesh) {
			skinned.push(mesh);
		}
	});
	// A loose bone (a weapon's stat clock) rides the gun if the item is one.
	const fallback =
		item.getObjectByName("weapon_bone") && pose.bones.has("weapon_bone")
			? "weapon_bone"
			: pose.bones.has("bip_pelvis")
				? "bip_pelvis"
				: (pose.bones.keys().next().value as string | undefined);
	const known = (bone: import("three").Object3D | null): string | undefined => {
		let at: import("three").Object3D | null = bone;
		while (at) {
			if (followsMerc(at.name) && pose.bones.has(at.name)) {
				return at.name;
			}
			at = at.parent;
		}
		return fallback;
	};
	const placed: import("three").SkinnedMesh[] = [];
	for (const mesh of skinned) {
		if (mesh.skeleton.bones.length === 0) {
			continue;
		}
		// Each vertex sits on one of the item's own bones: the item's inverse
		// bind matrix takes it into that bone's space (compression folds its
		// unpacking into these too), and the merc's bone of the same name
		// carries it. A bone the merc lacks hands its vertices to the nearest
		// bone above it that the merc has, placed by the item's rest pose.
		// Every bone uses its own matrix: some items' bones (a stat clock)
		// rest away from their bind pose, so no one bone can stand for all.
		const names = mesh.skeleton.bones.map((bone) => known(bone));
		if (names.some((name) => !name)) {
			continue;
		}
		const bones = names.map(
			(name) => pose.bones.get(name as string) as import("three").Bone
		);
		// Item and model can be built in different units: the class models
		// and items in TF2's inches under a 0.0254 root, a robot built in
		// metres. Each bone's own space is scaled to the model's bone, so a
		// hat keeps its size on any skeleton (1 for a class model).
		const unitFix = (name: string, frame: import("three").Object3D) => {
			const model = pose.inverses.get(name);
			const ratio = model
				? frame.matrixWorld.getMaxScaleOnAxis() * model.getMaxScaleOnAxis()
				: 1;
			return new THREE.Matrix4().makeScale(ratio, ratio, ratio);
		};
		const inverses = mesh.skeleton.bones.map((bone, index) => {
			const name = names[index] as string;
			const own = mesh.skeleton.boneInverses[index] as import("three").Matrix4;
			if (bone.name === name) {
				return unitFix(name, bone).multiply(own);
			}
			let at: import("three").Object3D | null | undefined = bone.parent;
			while (at && at.name !== name) {
				at = at.parent;
			}
			// Not above it (a loose bone given to the gun or the pelvis): the
			// item's own bone of that name, if it has one, by the rest pose.
			at ??= item.getObjectByName(name);
			if (!at) {
				return unitFix(name, bone).multiply(own);
			}
			return unitFix(name, at).multiply(
				at.matrixWorld.clone().invert().multiply(bone.matrixWorld).multiply(own)
			);
		});
		mesh.bind(new THREE.Skeleton(bones, inverses), new THREE.Matrix4());
		mesh.frustumCulled = false;
		mesh.userData.rnItem = true;
		placed.push(mesh);
	}
	for (const mesh of placed) {
		merc.add(mesh);
	}
	return placed;
}

export interface DressedMerc {
	/** How many of the dress's models went on; one that failed to load is
	 * left off and not counted. */
	on: number;
	/** Takes everything put on back off, and frees it. */
	undress: () => void;
}

/**
 * Loads the dress's models and puts them on the merc, with the body group
 * choices its items ask for. Answers once every model is on (a model that
 * fails to load is left off).
 */
export async function putOn(
	THREE: Three,
	load: (url: string) => Promise<{ scene: Object3D }>,
	merc: Object3D,
	dress: MercDress,
	paintless = false
): Promise<DressedMerc> {
	const switched = showBodygroups(merc, dress.groups);
	const added: Object3D[] = [];
	let on = 0;
	const pose = mercBindPose(THREE, merc);
	await Promise.all(
		dress.parts.map(async (part) => {
			try {
				const gltf = await load(tfModelUrl(part.model));
				paintMaterials(THREE, gltf.scene, paintless ? undefined : part.paint);
				added.push(...bonemerge(THREE, merc, pose, gltf.scene));
				on += 1;
			} catch {
				// Left off: the merc still stands.
			}
		})
	);
	return {
		on,
		undress() {
			for (const child of switched) {
				child.visible = !child.visible;
			}
			for (const mesh of added) {
				mesh.removeFromParent();
				const skinned = mesh as import("three").SkinnedMesh;
				if (!skinned.isSkinnedMesh) {
					continue;
				}
				skinned.geometry.dispose();
				const list = Array.isArray(skinned.material)
					? skinned.material
					: [skinned.material];
				for (const material of list) {
					for (const value of Object.values(material)) {
						if (value instanceof THREE.Texture) {
							value.dispose();
						}
					}
					material.dispose();
				}
			}
		},
	};
}
