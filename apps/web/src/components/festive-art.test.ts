// The Festive weapon a robot tile carries (the contracts wave bar, the
// Collector's Book, a map's robots) is the Festive version of the weapon its
// popfile puts in its hands, never one picked by its class: checked on every
// loadout of the roster, each mission's included, against the icons the
// committed cosmetics manifest lists.

import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
	festiveBaseModel,
	MVM_ROBOTS,
	type MvmRobotLoadout,
	robotById,
	robotHeldItem,
	robotLoadoutOn,
} from "@renown/game-data";

import { festiveArtOf, festiveWeaponIcon } from "./festive-art";

const MANIFEST = join(
	import.meta.dir,
	"..",
	"..",
	"public",
	"assets",
	"renown",
	"cosmetics",
	"manifest.json"
);
const ART = festiveArtOf(JSON.parse(readFileSync(MANIFEST, "utf8")));

/** Every loadout of the roster: each robot's main one and each mission's. */
function loadouts(): [string, MvmRobotLoadout | null][] {
	return MVM_ROBOTS.flatMap((robot): [string, MvmRobotLoadout | null][] => [
		[robot.name, robot.loadout],
		...(robot.loadoutVariants ?? []).map(
			(variant): [string, MvmRobotLoadout] => [
				`${robot.name} on ${variant.missionIds.join(", ")}`,
				variant.loadout,
			]
		),
	]);
}

function iconOf(id: string, missionId?: string): string | null {
	const robot = robotById(id);
	if (!robot) {
		throw new Error(`the roster has no ${id}`);
	}
	return festiveWeaponIcon(ART, robotLoadoutOn(robot, missionId))?.name ?? null;
}

describe("a robot's Festive weapon is the weapon its popfile puts in its hands", () => {
	test("the manifest lists Festive weapons by model", () => {
		expect(ART.weapons.map((weapon) => weapon.name)).toContain(
			"Festive Minigun"
		);
	});

	test("every loadout: the Festive version of its held weapon, or none", () => {
		const faults = loadouts().flatMap(([label, loadout]) => {
			const held = loadout ? robotHeldItem(loadout)?.model : undefined;
			const festive = ART.weapons.find(
				(weapon) => festiveBaseModel(weapon.model) === held
			);
			const icon = festiveWeaponIcon(ART, loadout);
			return icon?.name === festive?.name
				? []
				: [`${label}: ${icon?.name ?? "none"}, holds ${held ?? "nothing"}`];
		});
		expect(faults).toEqual([]);
	});

	test("the Giant Demoknight and the Demoknights carry no grenade launcher", () => {
		expect(iconOf("giant-demoknight")).toBeNull();
		expect(iconOf("giant-demoknight", "mvm_ghost_town")).toBeNull();
		expect(iconOf("demoknight")).toBeNull();
		expect(iconOf("demoman")).toBe("Festive Grenade Launcher");
	});

	test("the Heavies: a minigun only for the ones that hold one", () => {
		expect(iconOf("heavy")).toBe("Festive Minigun");
		expect(iconOf("giant-deflector-heavy")).toBe("Festive Minigun");
		expect(iconOf("heavy-shotgun")).toBe("Festive Shotgun");
		expect(iconOf("heavyweight-champ")).toBeNull();
		expect(iconOf("heavyweight-champ", "mvm_bigrock")).toBeNull();
		expect(iconOf("heavy-mittens")).toBeNull();
		expect(iconOf("steel-gauntlet")).toBeNull();
		expect(iconOf("captain-punch")).toBeNull();
	});
});
