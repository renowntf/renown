// The Demoman check: built from the real GLBs, catalogs and stand poses in
// public/ by titan.tf's stage (the vendored merc-build, as the site builds
// him).
// - Pose from data: every held weapon of every class has the stand pose of
//   its anim slot (items_game), and the Demoman's launchers take theirs.
// - Shields ride the class's weapon_targe on the left forearm.
// - The Crone's Dome, the boots and the medal sit where TF2's bonemerge puts
//   them, and no body part is hidden but the groups the item names.
// Each fault kind has a case built to have it, which must fail the check.
//
// Limits, from this check's numbers on 8 Dec 2026 (titan.tf's stage gives
// the same): every item here is within 0.000 cm of where TF2 draws it, while
// a bone the class has but the item does not follow puts it 0.99 cm (the Wee
// Booties' left foot) to 114 cm (the Crone's Dome on the pelvis) off, so
// MISS is 0.1 cm. TF2 puts the nearest point of a shield 6.9 (Chargin'
// Targe) to 10.0 cm (Tide Turner) from bip_lowerArm_L, and one that misses
// weapon_targe 23 cm or more, so SHIELD_REACH is 11 cm.

import { describe, expect, test } from "bun:test";
import { join } from "node:path";
import type { TfPosition } from "@renown/game-data";

import type { StageItem } from "../tf-stage/dress";
import { buildMerc } from "../tf-stage/merc-build";
import { mercOutfit } from "./catalog";
import { dressMerc, type EditModel, loadGlbFile } from "./grip";
import {
	CLASS_IDS,
	catalogOf,
	GLB_TIMEOUT,
	posesMissing,
	RENOWN_ASSETS,
	stancesOf,
} from "./real-assets";
import {
	carrierNames,
	engineMiss,
	foreignBones,
	gapToBone,
	shownParts,
	wornMeshes,
} from "./worn-fit";

const MISS = 0.1;
const SHIELD_REACH = 11;

const demoman = catalogOf("demoman");

/** The Demoman's shields, by definition index. */
const SHIELDS = ["131", "1144", "406", "1099"];
/** Worn items with the bone each rides that the class has. */
const WORN: [defindex: string, bone: string][] = [
	["920", "bip_head"], // The Crone's Dome
	["405", "bip_foot_L"], // Ali Baba's Wee Booties
	["608", "bip_foot_R"], // The Bootlegger
	["726", "medal_bone"], // Operation Steel Trap Badge
	...SHIELDS.map((defindex): [string, string] => [defindex, "weapon_targe"]),
];

/** An edit that renames one bone of the item, so the item cannot follow
 * the class's bone of that name: the fault the check must catch. */
const unfollow =
	(bone: string): EditModel =>
	(_model, gltf) => {
		gltf.scene.traverse((node) => {
			if (node.name === bone) {
				node.name = `${bone}_unfollowed`;
			}
		});
	};

/** The Demoman wearing one item over his stock weapons, in the pose of the
 * weapon in his hands, as /loadout draws him. */
async function wearing(
	defindex: string,
	edit?: EditModel,
	extra: StageItem[] = []
) {
	const entry = demoman.items[defindex];
	const position = (entry?.s === "cosmetic" ? "misc" : entry?.s) as TfPosition;
	const outfit = mercOutfit(demoman, [
		{ defindex: Number(defindex), position, quality: 6 },
	]);
	const merc = await dressMerc(
		buildMerc,
		RENOWN_ASSETS,
		"demoman",
		[...outfit.items, ...extra],
		outfit.pose as string,
		edit
	);
	const reference = await loadGlbFile(
		join(RENOWN_ASSETS.models, `${entry?.m}.glb`)
	);
	const meshes = wornMeshes(merc);
	return { entry, merc, meshes, miss: engineMiss(merc, meshes, reference) };
}

/** The parts a bare Demoman shows, less the groups an item names. */
async function partsLeft(groups: Record<string, number> = {}) {
	const outfit = mercOutfit(demoman, []);
	const bare = await dressMerc(
		buildMerc,
		RENOWN_ASSETS,
		"demoman",
		outfit.items,
		outfit.pose as string
	);
	return shownParts(bare).filter(
		(part) => !Object.hasOwn(groups, part.split("/")[0] as string)
	);
}

describe("pose from data: each weapon stands in its anim slot's pose", () => {
	test("the Demoman's launchers take each other's poses, as in TF2", () => {
		expect(mercOutfit(demoman, []).pose).toBe("secondary");
		expect(mercOutfit(demoman, [], { hold: "secondary" }).pose).toBe("primary");
		expect(demoman.items).toMatchObject({
			"19": { a: "secondary" },
			"20": { a: "primary" },
		});
	});

	test("every held weapon of every class has its TF2 stand pose", () => {
		for (const cls of CLASS_IDS) {
			expect(posesMissing(catalogOf(cls), stancesOf(cls))).toEqual([]);
		}
	});

	test("a class without a weapon's pose fails (no item1: the Eyelander)", () => {
		const { item1: _item1, ...stances } = stancesOf("demoman");
		expect(posesMissing(demoman, stances)).toContain(
			"132 The Eyelander: item1"
		);
	});
});

describe("worn items sit where TF2's bonemerge puts them", () => {
	for (const [defindex, bone] of WORN) {
		test(
			`${demoman.items[defindex]?.n} rides the class's ${bone}`,
			async () => {
				const { entry, merc, meshes, miss } = await wearing(defindex);
				expect(meshes.length).toBeGreaterThan(0);
				expect(foreignBones(merc, meshes)).toEqual([]);
				expect(carrierNames(meshes)).toContain(bone);
				expect(miss.checked).toBeGreaterThan(0);
				expect(miss.miss).toBeLessThanOrEqual(MISS);
				expect(shownParts(merc)).toEqual(await partsLeft(entry?.b));
			},
			GLB_TIMEOUT
		);
		test(
			`${demoman.items[defindex]?.n} not following ${bone} fails`,
			async () => {
				const { miss } = await wearing(defindex, unfollow(bone));
				expect(miss.miss).toBeGreaterThan(MISS);
			},
			GLB_TIMEOUT
		);
	}

	for (const defindex of SHIELDS) {
		test(
			`${demoman.items[defindex]?.n} is on the left forearm`,
			async () => {
				const { merc, meshes } = await wearing(defindex);
				expect(carrierNames(meshes)).toEqual(["weapon_targe"]);
				expect(gapToBone(merc, meshes, "bip_lowerArm_L")).toBeLessThanOrEqual(
					SHIELD_REACH
				);
			},
			GLB_TIMEOUT
		);
	}

	test(
		"a shield off weapon_targe is off the forearm, and fails",
		async () => {
			const { merc, meshes } = await wearing("131", unfollow("weapon_targe"));
			expect(gapToBone(merc, meshes, "bip_lowerArm_L")).toBeGreaterThan(
				SHIELD_REACH
			);
		},
		GLB_TIMEOUT
	);

	test(
		"the Crone's Dome leaves his head on (it names no group of his)",
		async () => {
			const { merc } = await wearing("920");
			expect(shownParts(merc)).toContain("demo/0");
		},
		GLB_TIMEOUT
	);

	test(
		"an item that hides his head fails the body part check",
		async () => {
			const { entry, merc } = await wearing("920", undefined, [
				{ bodygroups: { demo: 1 }, model: "" },
			]);
			expect(shownParts(merc)).not.toContain("demo/0");
			expect(shownParts(merc)).not.toEqual(await partsLeft(entry?.b));
		},
		GLB_TIMEOUT
	);
});
