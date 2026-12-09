// A robot TF2 sends with a sword in hand and a shield on its arm (the
// Demoknight, the Giant Demoknight that Sir Sleighs-a-Lot is, the Samurai
// Demo) is drawn that way on both stages that draw a roster robot: its robot
// file (robot-dossier.tsx, through robotStage) and the community boss
// (boss-stage.tsx, through bossPreview, with the season's hat and without).
// A robot whose template gives it no primary never shows one: not in its
// hands, not worn, and not the stock primary its robot model was built
// holding (dropBakedWeapon, on the real robot GLBs). Both stages hand the
// stage a loadout; a robot drawn without one keeps that baked weapon, which
// is how the boss came to hold a grenade launcher on 8 Dec.

import { describe, expect, test } from "bun:test";
import { join } from "node:path";
import {
	type CommunityGoalDefinition,
	DEFAULT_COMMUNITY_GOALS,
	MVM_ROBOTS,
	type MvmRobotDefinition,
	type MvmRobotLoadout,
	type MvmRobotPreview,
	robotPreview,
} from "@renown/game-data";
import { eachMesh } from "@/lib/tf-stage/tree";
import { loadGlbFile, NODE_KIT } from "@/lib/tf-stage-renown/grip";
import { GLB_TIMEOUT, RENOWN_PUBLIC } from "@/lib/tf-stage-renown/real-assets";
import {
	dropBakedWeapon,
	robotModelUrl,
	robotStageInput,
} from "@/lib/tf-stage-renown/robot";
import { robotStage } from "../portal/robot-stage";
import { bossArt, bossPreview } from "./boss-art";
import { bossHat } from "./boss-hat";

/** The robots of TF2's templates that hold a sword and wear a shield. The
 * data must keep finding every one of them (and may find more). */
const NAMED_KNIGHTS = ["demoknight", "giant-demoknight", "samurai-demo"];
const BAKED_WEAPON = "models/weapons/";

function heldItem(loadout: MvmRobotLoadout) {
	return loadout.items.find((item) => item.slot === loadout.held && !item.worn);
}

/** A sword (or other melee weapon) in its hands and a shield worn. */
function holdsMeleeWithShield(loadout: MvmRobotLoadout): boolean {
	return (
		loadout.held === "melee" &&
		loadout.items.some((item) => item.slot === "secondary" && item.worn)
	);
}

/** Its template gives it no primary to draw: none in its items, or its
 * WeaponRestrictions keep it to another slot. */
function hasNoPrimary(loadout: MvmRobotLoadout): boolean {
	const primary = loadout.items.some(
		(item) => item.slot === "primary" && !item.worn && item.model
	);
	return !primary || (loadout.restriction ?? "primary") !== "primary";
}

/** Each loadout of a robot: its usual one and the missions' variants. */
function loadoutsOf(robot: MvmRobotDefinition) {
	return [
		...(robot.loadout ? [{ label: robot.name, loadout: robot.loadout }] : []),
		...(robot.loadoutVariants ?? []).map((variant) => ({
			label: `${robot.name} on ${variant.missionIds.join(", ")}`,
			loadout: variant.loadout,
		})),
	];
}

const SIR_SLEIGHS = DEFAULT_COMMUNITY_GOALS.find(
	(goal) => goal.boss.name === "Sir Sleighs-a-Lot"
);
if (!SIR_SLEIGHS) {
	throw new Error("no Sir Sleighs-a-Lot among the community goals");
}

/** The same goal with this robot as its boss. */
function goalOf(robot: MvmRobotDefinition): CommunityGoalDefinition {
	return {
		...(SIR_SLEIGHS as CommunityGoalDefinition),
		boss: {
			...(SIR_SLEIGHS as CommunityGoalDefinition).boss,
			robotId: robot.id,
		},
	};
}

/** Every preview a stage builds this robot from: the robot file's, the
 * boss's in the festive season (hat swapped in) and out of it. A mission
 * variant is drawn from its own loadout. */
function previewsOf(
	robot: MvmRobotDefinition,
	loadout: MvmRobotLoadout
): { path: string; preview: MvmRobotPreview | null }[] {
	if (loadout !== robot.loadout) {
		return [{ path: "variant", preview: robotPreview(loadout) }];
	}
	const art = bossArt(goalOf(robot));
	return [
		{ path: "robot file", preview: robotStage(robot).preview },
		{ path: "boss", preview: bossPreview(art, null) },
		{ path: "festive boss", preview: bossPreview(art, bossHat(robot, true)) },
	];
}

/** What is wrong with how a stage draws a sword-and-shield robot. */
function knightFaults(
	loadout: MvmRobotLoadout,
	preview: MvmRobotPreview | null
): string[] {
	if (!preview) {
		return ["no loadout: the bare model with its baked weapon"];
	}
	const faults: string[] = [];
	const sword = heldItem(loadout)?.model;
	const held = preview.wear.filter((worn) => worn.held);
	if (held.length !== 1 || held[0]?.model !== sword) {
		faults.push(
			`holds ${held.map((worn) => worn.model).join(", ") || "nothing"}, not ${sword}`
		);
	}
	for (const shield of loadout.items.filter(
		(item) => item.slot === "secondary" && item.worn
	)) {
		const on = preview.wear.find((worn) => worn.model === shield.model);
		if (!on || on.held) {
			faults.push(`does not wear its shield ${shield.model}`);
		}
	}
	const input = robotStageInput(preview);
	if (input.items[0]?.model !== sword || !input.items[0]?.held) {
		faults.push("the stage is not given its sword first, in its hands");
	}
	if (input.modelUrl !== robotModelUrl(loadout.model)) {
		faults.push(`built on ${input.modelUrl}`);
	}
	return faults;
}

/** A primary its template does not give it, drawn anyway. */
function primaryFaults(
	loadout: MvmRobotLoadout,
	preview: MvmRobotPreview | null
): string[] {
	if (!preview) {
		return ["no loadout: the bare model with its baked primary"];
	}
	const primaries = new Set(
		loadout.items.flatMap((item) =>
			item.slot === "primary" && !item.worn && item.model ? [item.model] : []
		)
	);
	const drawn = preview.wear.filter((worn) => primaries.has(worn.model));
	const faults = drawn.map((worn) => `shows the primary ${worn.model}`);
	if (preview.pose === "primary") {
		faults.push("stands in the primary pose");
	}
	return faults;
}

const KNIGHTS = MVM_ROBOTS.filter((robot) =>
	loadoutsOf(robot).some(({ loadout }) => holdsMeleeWithShield(loadout))
);
const NO_PRIMARY = MVM_ROBOTS.filter((robot) =>
	loadoutsOf(robot).some(({ loadout }) => hasNoPrimary(loadout))
);

describe("a sword-and-shield robot holds its sword and wears its shield", () => {
	test("the data finds every Demoknight of TF2's templates", () => {
		expect(KNIGHTS.map((robot) => robot.id)).toEqual(
			expect.arrayContaining(NAMED_KNIGHTS)
		);
	});

	test("on its robot file and as the boss, with the season's hat and without", () => {
		const faults = KNIGHTS.flatMap((robot) =>
			loadoutsOf(robot)
				.filter(({ loadout }) => holdsMeleeWithShield(loadout))
				.flatMap(({ label, loadout }) =>
					previewsOf(robot, loadout).flatMap(({ path, preview }) =>
						knightFaults(loadout, preview).map(
							(fault) => `${label} (${path}): ${fault}`
						)
					)
				)
		);
		expect(faults).toEqual([]);
	});

	test("Sir Sleighs-a-Lot holds the Claymore and wears the Chargin' Targe and the B.M.O.C.", () => {
		const art = bossArt(SIR_SLEIGHS as CommunityGoalDefinition);
		const preview = bossPreview(art, bossHat(art.robot, true));
		expect(preview?.wear).toEqual([
			{ held: true, model: "weapons/c_models/c_claymore/c_claymore" },
			{ model: "workshop/player/items/demo/demo_booties/demo_booties" },
			{ model: "weapons/c_models/c_targe/c_targe" },
			{ model: "player/items/all_class/xms_santa_hat_demo" },
		]);
		expect(preview?.pose).toBe("item1");
	});
});

describe("a robot with no primary never shows one", () => {
	test("on its robot file and as the boss", () => {
		const faults = NO_PRIMARY.flatMap((robot) =>
			loadoutsOf(robot)
				.filter(({ loadout }) => hasNoPrimary(loadout))
				.flatMap(({ label, loadout }) =>
					previewsOf(robot, loadout).flatMap(({ path, preview }) =>
						primaryFaults(loadout, preview).map(
							(fault) => `${label} (${path}): ${fault}`
						)
					)
				)
		);
		expect(faults).toEqual([]);
		expect(NO_PRIMARY.length).toBeGreaterThan(NAMED_KNIGHTS.length);
	});

	test(
		"the stock primary each such robot model was built holding comes off",
		async () => {
			const models = [
				...new Set(
					NO_PRIMARY.flatMap((robot) =>
						loadoutsOf(robot).map(({ loadout }) => loadout.model)
					)
				),
			];
			const left: string[] = [];
			const baked: string[] = [];
			for (const model of models) {
				// biome-ignore lint/performance/noAwaitInLoops: one GLB in memory at a time
				const gltf = await loadGlbFile(
					join(RENOWN_PUBLIC, "robots", "models", `${model}.glb`)
				);
				const weapons = () => {
					let count = 0;
					eachMesh(gltf.scene, (mesh) => {
						const materials = [mesh.material].flat();
						if (
							materials.length > 0 &&
							materials.every((material) =>
								material.name.toLowerCase().startsWith(BAKED_WEAPON)
							)
						) {
							count += 1;
						}
					});
					return count;
				};
				if (weapons() > 0) {
					baked.push(model);
				}
				dropBakedWeapon(NODE_KIT.THREE, gltf.scene);
				if (weapons() > 0) {
					left.push(`${model}: still holds its baked weapon`);
				}
			}
			expect(left).toEqual([]);
			// The Demoknights' models were built holding the grenade launcher
			// (the Sentry Buster's holds nothing).
			expect(baked).toEqual(expect.arrayContaining(["demo", "demo_boss"]));
		},
		GLB_TIMEOUT * 4
	);
});
