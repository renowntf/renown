// The check that a robot's 3D preview is its template: what titan.tf's stage
// is given for it (robotStageInput in lib/tf-stage-renown/robot, from
// robot-stage.ts) against the roster's template loadout, read here on its
// own terms, as TF2 draws a robot: the weapon in its hands, everything it
// wears, the extra model of everything it carries, BLU, in the stand pose of
// the weapon in its hands. robot-stage.test.ts runs it over every robot and
// every loadout a mission gives one instead.

import type { MvmRobotItem, MvmRobotLoadout } from "@renown/game-data";
import { robotDrawsItems } from "@renown/game-data";

import {
	type RobotStageInput,
	robotModelUrl,
	robotStageInput,
	robotStanceUrl,
} from "@/lib/tf-stage-renown/robot";

import type { RobotStage } from "./robot-stage";

/** What the site serves, as the check sees it. */
export interface RobotAssets {
	/** Item models the site serves, under models/ without .glb. */
	itemModels: ReadonlySet<string>;
	/** Robot model names in robots/models/. */
	robotModels: ReadonlySet<string>;
	/** The pose slots in a robot model's pose file; undefined with no file. */
	stanceSlots: (model: string) => ReadonlySet<string> | undefined;
}

/** The model name of the Tank, which carries nothing. */
const TANK = "tank";

/** The template's weapon in hand: the held slot's item, never a worn one,
 * and none on a model TF2 draws bare (the Sentry Buster). */
function heldItem(loadout: MvmRobotLoadout): MvmRobotItem | undefined {
	return loadout.held && robotDrawsItems(loadout.model)
		? loadout.items.find((item) => item.slot === loadout.held && !item.worn)
		: undefined;
}

/** The models TF2 draws on the robot, by its template, with their paint. */
function templateModels(loadout: MvmRobotLoadout): Map<string, number | null> {
	const out = new Map<string, number | null>();
	if (!robotDrawsItems(loadout.model)) {
		return out;
	}
	const put = (model: string | undefined, item: MvmRobotItem) => {
		if (model && !out.has(model)) {
			out.set(model, item.paint ?? null);
		}
	};
	const held = heldItem(loadout);
	if (held) {
		put(held.model, held);
	}
	for (const item of loadout.items) {
		if (item.slot === "cosmetic" || item.worn) {
			put(item.model, item);
		}
		put(item.extra, item);
	}
	return out;
}

function stanceFaults(
	loadout: MvmRobotLoadout,
	input: RobotStageInput,
	assets: RobotAssets
): string[] {
	const held = heldItem(loadout);
	// A bare model still stands in its template's pose, from its own file.
	const bareSlot = robotDrawsItems(loadout.model) ? null : loadout.pose;
	const slot = held ? (held.anim ?? held.slot) : bareSlot;
	if (!slot) {
		return input.stanceUrl ? [`stands in ${input.pose}, holds nothing`] : [];
	}
	const faults: string[] = [];
	if (input.pose !== slot) {
		faults.push(`pose ${input.pose}, its weapon's is ${slot}`);
	}
	if (input.stanceUrl !== robotStanceUrl(loadout.model)) {
		faults.push(`pose file ${input.stanceUrl ?? "none"} is not its model's`);
	}
	if (!assets.stanceSlots(loadout.model)?.has(slot)) {
		faults.push(`${loadout.model} has no ${slot} pose`);
	}
	return faults;
}

function heldFaults(loadout: MvmRobotLoadout, input: RobotStageInput) {
	const heldModel = heldItem(loadout)?.model;
	const inHands = input.items.filter((item) => item.held);
	const holds = inHands.map((item) => item.model).join(", ") || "nothing";
	if (heldModel && (inHands.length !== 1 || inHands[0]?.model !== heldModel)) {
		return [`holds ${holds}, its weapon is ${heldModel}`];
	}
	if (!heldModel && inHands.length > 0) {
		return [`holds ${holds}, its template holds nothing`];
	}
	return [];
}

function wearFaults(
	loadout: MvmRobotLoadout,
	input: RobotStageInput,
	assets: RobotAssets
): string[] {
	const faults: string[] = [];
	const want = templateModels(loadout);
	const drawn = new Map(input.items.map((item) => [item.model, item]));
	if (want.size > 0 && input.items.length === 0) {
		faults.push("drawn as the bare class");
	}
	for (const [model, paint] of want) {
		const item = drawn.get(model);
		if (!item) {
			faults.push(`does not wear ${model}`);
		} else if ((item.paint ?? null) !== paint) {
			faults.push(`${model} painted ${item.paint ?? "none"}, not ${paint}`);
		}
	}
	for (const model of drawn.keys()) {
		if (!want.has(model)) {
			faults.push(`wears ${model}, not in its template`);
		}
		if (!assets.itemModels.has(model)) {
			faults.push(`${model} is not served`);
		}
	}
	return [...faults, ...heldFaults(loadout, input)];
}

/** Every way the stage's robot differs from the template loadout (null for
 * the Tank); empty when none. */
export function robotStageFaults(
	loadout: MvmRobotLoadout | null,
	stage: RobotStage,
	assets: RobotAssets
): string[] {
	const model = loadout ? loadout.model : TANK;
	const faults: string[] = [];
	if (stage.modelUrl !== robotModelUrl(model)) {
		faults.push(`model ${stage.modelUrl}, its template's is ${model}`);
	}
	if (!assets.robotModels.has(model)) {
		faults.push(`robot model ${model} is not served`);
	}
	if (!loadout) {
		return stage.preview ? [...faults, "the Tank carries a loadout"] : faults;
	}
	if (!stage.preview) {
		return [...faults, "drawn as the bare class"];
	}
	const input = robotStageInput(stage.preview);
	if (input.team !== loadout.skin) {
		faults.push(`skin ${input.team}, robots are BLU`);
	}
	if (stage.preview.headScale !== loadout.headScale) {
		faults.push(
			`head scale ${stage.preview.headScale ?? 1}, its template's is ${loadout.headScale ?? 1}`
		);
	}
	return [
		...faults,
		...wearFaults(loadout, input, assets),
		...stanceFaults(loadout, input, assets),
	];
}
