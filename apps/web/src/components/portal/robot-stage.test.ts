import { describe, expect, test } from "bun:test";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import {
	MVM_ROBOTS,
	type MvmRobotDefinition,
	type MvmRobotPreview,
	robotById,
	robotDrawsItems,
	robotHeldItem,
	robotLoadoutOn,
	robotWearModels,
} from "@renown/game-data";

import { robotStage } from "./robot-stage";
import { type RobotAssets, robotStageFaults } from "./robot-stage-check";

const REPO = join(import.meta.dir, "..", "..", "..", "..", "..");
const PUBLIC = join(REPO, "apps", "web", "public", "assets", "renown");
/** The converter's lists: the catalog's models (tools/tf-items.ts) and the
 * robots' (tools/robot-roster.ts). titan.tf's conversion of them is what
 * /assets/renown/tf/models serves. */
const LISTS = join(REPO, "tools", "tf-loadout", "out");
/** The converted models on a machine that has them (titan.tf's folder). */
const TF_ASSETS = process.env.TF_ASSETS ?? "E:\\party-tf\\assets";
const LINE_BREAK = /\r?\n/;

function lines(file: string): string[] {
	return readFileSync(join(LISTS, file), "utf8")
		.split(LINE_BREAK)
		.filter(Boolean);
}

function stanceSlots(model: string): ReadonlySet<string> | undefined {
	const path = join(PUBLIC, "stances", "robots", `${model}.json`);
	return existsSync(path)
		? new Set(Object.keys(JSON.parse(readFileSync(path, "utf8"))))
		: undefined;
}

/** What titan.tf's box serves (hype's conversion). */
const BOX_MODELS = new Set(lines("models-all.txt"));
/** Robot models outside it, served once Infra uploads them to the box
 * (tools/robot-roster.ts writes the list). */
const UPLOAD = lines("models-robots-upload.txt");

const ASSETS: RobotAssets = {
	itemModels: new Set([...BOX_MODELS, ...UPLOAD]),
	robotModels: new Set(
		readdirSync(join(PUBLIC, "robots", "models"))
			.filter((name) => name.endsWith(".glb"))
			.map((name) => name.slice(0, -".glb".length))
	),
	stanceSlots,
};

describe("every robot's preview is its template", () => {
	test("the stage is given each robot's template loadout, served, BLU, posed", () => {
		const faults = MVM_ROBOTS.flatMap((robot) =>
			robotStageFaults(robot.loadout, robotStage(robot), ASSETS).map(
				(fault) => `${robot.name}: ${fault}`
			)
		);
		expect(faults).toEqual([]);
	});

	test("every model of a loadout some missions give instead is served", () => {
		const missing = MVM_ROBOTS.flatMap((robot) =>
			(robot.loadoutVariants ?? []).flatMap((variant) =>
				robotWearModels(variant.loadout)
					.filter((model) => !ASSETS.itemModels.has(model))
					.map((model) => `${robot.name}: ${model}`)
			)
		);
		expect(missing).toEqual([]);
	});

	test(`served after Infra's upload: ${UPLOAD.join(", ")}`, () => {
		const worn = new Set(
			MVM_ROBOTS.flatMap((robot) =>
				[
					robot.loadout,
					...(robot.loadoutVariants ?? []).map((v) => v.loadout),
				].flatMap((loadout) => (loadout ? robotWearModels(loadout) : []))
			)
		);
		expect([...worn].filter((model) => !BOX_MODELS.has(model)).sort()).toEqual(
			[...UPLOAD].sort()
		);
	});

	test("a robot with weapons or cosmetics is never the bare class", () => {
		const bare = MVM_ROBOTS.filter(
			(robot) =>
				robot.loadout?.items.some((item) => item.model) &&
				robotDrawsItems(robot.loadout.model) &&
				!robotStage(robot).preview?.wear.length
		).map((robot) => robot.name);
		expect(bare).toEqual([]);
	});

	test("the Sentry Buster is its bomb alone: its Caber is never drawn", () => {
		const buster = robotById("sentry-buster");
		if (!buster?.loadout) {
			throw new Error("the roster has no Sentry Buster");
		}
		// The popfile still gives it the Caber for its blast.
		expect(
			buster.loadout.items.some((item) => item.model?.includes("c_caber"))
		).toBe(true);
		const stage = robotStage(buster);
		expect(stage.modelUrl).toEndWith("/sentry_buster.glb");
		expect(stage.preview?.wear).toEqual([]);
		expect(stage.preview?.pose).toBe(buster.loadout.pose);
		expect(robotStageFaults(buster.loadout, stage, ASSETS)).toEqual([]);
		// A Caber put back on the stage is a fault.
		const caber = "workshop/weapons/c_models/c_caber/c_caber";
		const withCaber = {
			...stage,
			preview: stage.preview && {
				...stage.preview,
				wear: [{ held: true as const, model: caber }],
			},
		};
		expect(
			robotStageFaults(buster.loadout, withCaber, ASSETS).join("\n")
		).toContain(`wears ${caber}, not in its template`);
	});

	test("every BLU texture the skin index names is served", () => {
		const index = JSON.parse(
			readFileSync(join(PUBLIC, "tf", "skins", "blu.json"), "utf8")
		) as { materials: Record<string, { map?: string }> };
		const missing = Object.values(index.materials)
			.flatMap((look) => (look.map ? [look.map] : []))
			.filter((map) => !existsSync(join(PUBLIC, "tf", "skins", `${map}.webp`)));
		expect(missing).toEqual([]);
	});

	test("the season's hat is BLU on a robot, as a boss wears it", () => {
		const index = JSON.parse(
			readFileSync(join(PUBLIC, "tf", "skins", "blu.json"), "utf8")
		) as { materials: Record<string, { tint?: string }> };
		expect(
			index.materials["models/player/items/all_class/xms_santahat"]?.tint
		).toBe("#5885a2");
	});

	test.skipIf(!existsSync(join(TF_ASSETS, "models")))(
		"every model a robot wears is converted (where the converted models are)",
		() => {
			const missing = MVM_ROBOTS.flatMap((robot) =>
				[
					robot.loadout,
					...(robot.loadoutVariants ?? []).map((v) => v.loadout),
				].flatMap((loadout) => (loadout ? robotWearModels(loadout) : []))
			).filter(
				(model) => !existsSync(join(TF_ASSETS, "models", `${model}.glb`))
			);
			expect([...new Set(missing)]).toEqual([]);
		}
	);
});

describe("the check catches each kind of fault", () => {
	const knight = robotById("giant-demoknight");
	if (!knight?.loadout) {
		throw new Error("the roster has no Giant Demoknight");
	}
	const { loadout } = knight;
	const good = robotStage(knight);
	const preview = good.preview as MvmRobotPreview;
	const withPreview = (change: Partial<MvmRobotPreview>) => ({
		...good,
		preview: { ...preview, ...change },
	});
	const faultsOf = (stage = good, assets = ASSETS) =>
		robotStageFaults(loadout, stage, assets).join("\n");
	const launcher = "weapons/c_models/c_grenadelauncher/c_grenadelauncher";
	const claymore = "weapons/c_models/c_claymore/c_claymore";

	test("the Giant Demoknight's own preview passes, its sword in its hands", () => {
		expect(faultsOf()).toBe("");
		expect(preview.wear[0]).toEqual({ held: true, model: claymore });
	});

	test("the bare class", () => {
		expect(faultsOf({ ...good, preview: null })).toContain(
			"drawn as the bare class"
		);
		expect(faultsOf(withPreview({ wear: [] }))).toContain(
			"drawn as the bare class"
		);
	});

	test("another weapon in its hands", () => {
		const faults = faultsOf(
			withPreview({
				wear: [{ held: true, model: launcher }, ...preview.wear.slice(1)],
			})
		);
		expect(faults).toContain(`holds ${launcher}, its weapon is ${claymore}`);
		expect(faults).toContain("not in its template");
	});

	test("its weapon drawn but not in its hands", () => {
		expect(
			faultsOf(
				withPreview({
					wear: preview.wear.map((worn) => ({ model: worn.model })),
				})
			)
		).toContain(`holds nothing, its weapon is ${claymore}`);
	});

	test("an item of its template left off", () => {
		expect(
			faultsOf(
				withPreview({
					wear: preview.wear.filter((worn) => !worn.model.includes("crown")),
				})
			)
		).toContain("does not wear player/items/demo/crown");
	});

	test("a paint its template does not give", () => {
		expect(
			faultsOf(
				withPreview({
					wear: preview.wear.map((worn) => ({ ...worn, paint: 0xff_00_00 })),
				})
			)
		).toContain("painted 16711680, not null");
	});

	test("the RED look", () => {
		expect(
			faultsOf(withPreview({ skin: "red" as MvmRobotPreview["skin"] }))
		).toContain("skin red");
	});

	test("another stand pose, or none", () => {
		expect(faultsOf(withPreview({ pose: "primary" }))).toContain(
			"pose primary, its weapon's is item1"
		);
		expect(faultsOf(withPreview({ pose: null }))).toContain(
			"pose file none is not its model's"
		);
	});

	test("another robot model", () => {
		expect(
			faultsOf({ ...good, modelUrl: "/assets/renown/robots/models/demo.glb" })
		).toContain("its template's is demo_boss");
	});

	test("a head scale its template does not set", () => {
		expect(faultsOf(withPreview({ headScale: 2 }))).toContain(
			"head scale 2, its template's is 1"
		);
	});

	test("a model the site does not serve", () => {
		const itemModels = new Set(ASSETS.itemModels);
		itemModels.delete("player/items/demo/crown");
		expect(faultsOf(good, { ...ASSETS, itemModels })).toContain(
			"player/items/demo/crown is not served"
		);
	});

	test("a pose the robot model's file lacks", () => {
		expect(
			faultsOf(good, { ...ASSETS, stanceSlots: () => new Set(["primary"]) })
		).toContain("demo_boss has no item1 pose");
	});

	test("a robot drawn with another mission's loadout", () => {
		const champ = robotById("heavyweight-champ");
		const variant = champ?.loadoutVariants?.[0];
		if (!(champ?.loadout && variant)) {
			throw new Error("the Heavyweight Champ has no mission loadout");
		}
		expect(
			robotStageFaults(variant.loadout, robotStage(champ), ASSETS).length
		).toBeGreaterThan(0);
	});
});

/** The loadout a mission's popfile gives a robot, read off the roster on
 * its own terms: the variant that lists the mission, else the main one. */
function popfileLoadout(robot: MvmRobotDefinition, missionId: string) {
	const variant = (robot.loadoutVariants ?? []).find((each) =>
		each.missionIds.includes(missionId)
	);
	return variant ? variant.loadout : robot.loadout;
}

/** The robot of an id, or the test fails. */
function robotOf(id: string): MvmRobotDefinition {
	const robot = robotById(id);
	if (!robot?.loadout) {
		throw new Error(`the roster has no ${id} with a loadout`);
	}
	return robot;
}

/** The models the stage puts on a robot on a mission, the held one first. */
function wornOn(id: string, missionId?: string): string[] {
	return (robotStage(robotOf(id), missionId).preview?.wear ?? []).map((worn) =>
		worn.held ? `held ${worn.model}` : worn.model
	);
}

describe("on every mission the stage wears that mission's loadout", () => {
	test("every robot on every mission that sends it, and every variant's missions", () => {
		const faults = MVM_ROBOTS.flatMap((robot) => {
			const missions = new Set([
				...robot.missions.map((sighting) => sighting.missionId),
				...(robot.loadoutVariants ?? []).flatMap((each) => each.missionIds),
			]);
			return [...missions].flatMap((missionId) =>
				robotStageFaults(
					popfileLoadout(robot, missionId),
					robotStage(robot, missionId),
					ASSETS
				).map((fault) => `${robot.name} on ${missionId}: ${fault}`)
			);
		});
		expect(faults).toEqual([]);
	});

	test("the Giant Demoknight: Eyelander in hand, Targe and Booties worn, its crown or Ghost Town's skull", () => {
		const claymore = "weapons/c_models/c_claymore/c_claymore";
		const targe = "weapons/c_models/c_targe/c_targe";
		const booties = "workshop/player/items/demo/demo_booties/demo_booties";
		expect(wornOn("giant-demoknight").sort()).toEqual(
			[`held ${claymore}`, booties, targe, "player/items/demo/crown"].sort()
		);
		expect(wornOn("giant-demoknight", "mvm_coaltown_advanced2")).toEqual(
			wornOn("giant-demoknight")
		);
		expect(wornOn("giant-demoknight", "mvm_ghost_town").sort()).toEqual(
			[
				`held ${claymore}`,
				booties,
				targe,
				"player/items/all_class/skull_demo",
			].sort()
		);
		expect(robotStage(robotOf("giant-demoknight")).preview?.pose).toBe("item1");
	});

	test("the Heavies: each one's gloves or gun in hand and its own hat", () => {
		const kgb = "weapons/c_models/c_boxing_gloves/c_boxing_gloves";
		const fists = "workshop/weapons/c_models/c_fists_of_steel/c_fists_of_steel";
		const minigun = "weapons/c_models/c_minigun/c_minigun";
		const wizard = "player/items/all_class/trn_wiz_hat_heavy";
		expect(wornOn("heavyweight-champ")).toEqual([
			`held ${kgb}`,
			"player/items/heavy/pugilist_protector",
		]);
		// Big Rock sends it with the Gloves of Running Urgently and no hat.
		expect(wornOn("heavyweight-champ", "mvm_bigrock")).toEqual([`held ${kgb}`]);
		const gru = robotLoadoutOn(robotOf("heavyweight-champ"), "mvm_bigrock");
		expect(gru ? robotHeldItem(gru)?.id : null).toBe(1184);
		expect(wornOn("steel-gauntlet")).toEqual([`held ${fists}`]);
		expect(wornOn("captain-punch")).toEqual([
			`held ${fists}`,
			"player/items/heavy/trn_heavy_knight",
		]);
		expect(wornOn("heavy-mittens")).toEqual([
			"held workshop/weapons/c_models/c_xms_gloves/c_xms_gloves",
		]);
		expect(wornOn("giant-deflector-heavy")).toEqual([
			`held ${minigun}`,
			"player/items/mvm_loot/heavy/robo_ushanka",
		]);
		expect(wornOn("giant-deflector-heavy", "mvm_ghost_town")).toEqual([
			`held ${minigun}`,
			wizard,
		]);
		expect(wornOn("heavy", "mvm_ghost_town")).toEqual([
			`held ${minigun}`,
			wizard,
		]);
		expect(wornOn("heavy-shotgun")).toEqual([
			"held weapons/c_models/c_shotgun/c_shotgun",
		]);
	});
});
