import { describe, expect, test } from "bun:test";

import type {
	PopfileLoadoutLines,
	PopfileRobotLines,
} from "../../../tools/robot-roster/popfile-lines";
import { STOCK_ITEMS } from "../../../tools/tf-schema/classes";
import type { MvmRobotLoadout } from "../src/mvm-robot-loadout";
import { robotDrawsItems, robotPreview } from "../src/mvm-robot-preview";
import { MVM_ROBOTS, type MvmRobotDefinition } from "../src/mvm-robots";
import POPFILE_LINES from "./mvm-robot-popfile.generated.json";

// Every robot's loadout and 3D preview, checked against the Item,
// ItemAttributes and WeaponRestrictions lines of the popfile template that
// gives it. tools/robot-roster.ts writes those lines next to the roster
// (mvm-robot-popfile.generated.json) and mvm-robot-roster.test.ts builds
// both again from TF2's files where TF2 is installed, so this check runs on
// every build. The rules are TF2's, read again here rather than shared with
// the tool: the class's stock weapons, then each Item line replacing what
// is in its loadout slot; "item style override" and "set item tint RGB"
// (BLU's "2" first) for the look; WeaponRestrictions for the hands, else
// the first weapon of primary, secondary, melee.

const LINES = POPFILE_LINES as unknown as PopfileRobotLines[];

const HELD_ORDER = ["primary", "secondary", "melee"] as const;
const RESTRICTION_SLOT: Readonly<Record<string, string>> = {
	meleeonly: "melee",
	primaryonly: "primary",
	secondaryonly: "secondary",
};
const STYLE_OVERRIDE = "item style override";
const TINTS = ["set item tint rgb 2", "set item tint rgb"] as const;
const HEAD_SCALE = "head scale";

function valuesFor(lines: PopfileLoadoutLines, defindex: number) {
	return lines.itemAttributes.find((block) => block.defindex === defindex)
		?.values;
}

/** Where the roster's loadout or its preview departs from the template's
 * lines; empty when they agree. */
function popfileMismatches(
	lines: PopfileLoadoutLines,
	loadout: MvmRobotLoadout
): string[] {
	const out: string[] = [];
	const slots = new Map<string, number>(
		Object.entries(STOCK_ITEMS[lines.classId]).map(([slot, id]) => [
			slot,
			Number(id),
		])
	);
	for (const item of lines.items) {
		slots.set(item.slot, item.defindex);
	}
	const ids = loadout.items.map((item) => item.id);
	if (JSON.stringify(ids) !== JSON.stringify([...slots.values()])) {
		out.push(`items ${ids} where the popfile gives ${[...slots.values()]}`);
	}
	for (const item of loadout.items) {
		const values = valuesFor(lines, item.id);
		const style = Number(values?.[STYLE_OVERRIDE]);
		const tint = TINTS.map((key) => Number(values?.[key])).find((n) => n > 0);
		if (item.style !== (Number.isFinite(style) ? style : undefined)) {
			out.push(`item ${item.id} style ${item.style}, popfile ${style}`);
		}
		if (item.paint !== tint) {
			out.push(`item ${item.id} paint ${item.paint}, popfile ${tint}`);
		}
	}
	const inSlot = (slot: string) =>
		loadout.items.find((item) => item.id === slots.get(slot));
	const holdable = (slot: string) => {
		const item = inSlot(slot);
		return Boolean(item && item.slot !== "cosmetic" && !item.worn);
	};
	const restricted =
		RESTRICTION_SLOT[(lines.weaponRestrictions ?? "").toLowerCase()];
	const held =
		(restricted && holdable(restricted) ? restricted : undefined) ??
		HELD_ORDER.find(holdable) ??
		null;
	if (loadout.held !== held) {
		out.push(`holds ${loadout.held}, popfile ${held}`);
	}
	if (loadout.restriction !== restricted) {
		out.push(`restriction ${loadout.restriction}, popfile ${restricted}`);
	}
	const headScale = Number(lines.characterAttributes[HEAD_SCALE]);
	const scaled = headScale > 0 && headScale !== 1 ? headScale : undefined;
	if (loadout.headScale !== scaled) {
		out.push(`head scale ${loadout.headScale}, popfile ${scaled}`);
	}
	// The preview draws each Item line it keeps: the weapon in its hands,
	// every worn weapon and cosmetic.
	if (robotDrawsItems(loadout.model)) {
		const wear = robotPreview(loadout).wear;
		const heldItem = held ? inSlot(held) : undefined;
		for (const line of lines.items) {
			const item = loadout.items.find((each) => each.id === line.defindex);
			const drawn = wear.find((each) => each.model === item?.model);
			if (!item?.model || slots.get(line.slot) !== line.defindex) {
				continue;
			}
			if (item === heldItem && !drawn?.held) {
				out.push(`"${line.line}" is not in its hands`);
			} else if ((item.slot === "cosmetic" || item.worn) && !drawn) {
				out.push(`"${line.line}" is not drawn`);
			}
		}
	}
	return out;
}

function loadoutsOf(robot: MvmRobotDefinition) {
	return [
		robot.loadout,
		...(robot.loadoutVariants ?? []).map((each) => each.loadout),
	];
}

describe("every robot carries and wears what its popfile gives it", () => {
	test("every robot's loadouts have their template lines", () => {
		const shapes = (rows: { id: string; count: number }[]) =>
			rows.map((row) => `${row.id} ${row.count}`).sort();
		expect(
			shapes(LINES.map((row) => ({ count: row.loadouts.length, id: row.id })))
		).toEqual(
			shapes(
				MVM_ROBOTS.filter((robot) => robot.loadout).map((robot) => ({
					count: loadoutsOf(robot).length,
					id: robot.id,
				}))
			)
		);
	});

	test("each loadout and its preview match the popfile's Item, ItemAttributes and WeaponRestrictions lines", () => {
		const faults: string[] = [];
		for (const row of LINES) {
			const robot = MVM_ROBOTS.find((each) => each.id === row.id);
			for (const lines of row.loadouts) {
				const loadout = robot ? loadoutsOf(robot)[lines.variant] : null;
				const found = loadout
					? popfileMismatches(lines, loadout)
					: ["no loadout"];
				faults.push(...found.map((f) => `${row.id} #${lines.variant}: ${f}`));
			}
		}
		expect(faults).toEqual([]);
	});

	test("the Giant Demoknight's popfile: Eyelander in hand, Targe, Booties and crown on", () => {
		const knight = LINES.find((row) => row.id === "giant-demoknight");
		const lines = knight?.loadouts[0];
		expect(lines?.weaponRestrictions).toBe("MeleeOnly");
		expect(lines?.items.map((item) => item.defindex).sort()).toEqual([
			131, 132, 342, 405,
		]);
	});
});

describe("the popfile check catches each kind of fault", () => {
	const knight = MVM_ROBOTS.find(
		(robot) => robot.id === "giant-demoknight"
	) as MvmRobotDefinition;
	const loadout = knight.loadout as MvmRobotLoadout;
	const lines = LINES.find((row) => row.id === "giant-demoknight")
		?.loadouts[0] as PopfileLoadoutLines;

	test("its own loadout passes", () => {
		expect(popfileMismatches(lines, loadout)).toEqual([]);
	});

	test("an Item line left off", () => {
		const bare = {
			...loadout,
			items: loadout.items.filter((item) => item.id !== 131),
		};
		expect(popfileMismatches(lines, bare).join()).toContain("items");
	});

	test("a weapon in its hands the restriction does not give", () => {
		expect(
			popfileMismatches(lines, { ...loadout, held: "primary" }).join()
		).toContain("holds primary");
	});

	test("a style or paint its ItemAttributes do not give", () => {
		const painted = {
			...loadout,
			items: loadout.items.map((item) =>
				item.id === 342 ? { ...item, paint: 0xff0000 } : item
			),
		};
		expect(popfileMismatches(lines, painted).join()).toContain("paint");
		const styled = {
			...lines,
			itemAttributes: [
				{ defindex: 342, name: "x", values: { [STYLE_OVERRIDE]: "1" } },
			],
		};
		expect(popfileMismatches(styled, loadout).join()).toContain("style");
	});
});
