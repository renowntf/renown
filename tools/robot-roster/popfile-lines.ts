// The popfile lines behind every robot loadout in the roster: for each
// robot's main loadout and each of its variants, the class, the Item lines
// and ItemAttributes of the template that gave it, the WeaponRestrictions,
// and which item and loadout slot items_game.txt gives each Item line.
// tools/robot-roster.ts writes them next to the roster
// (packages/game-data/tests/mvm-robot-popfile.generated.json), so the check
// that each robot carries and wears what its popfile says
// (packages/game-data/tests/mvm-robot-popfile.test.ts) runs on every build,
// not only where TF2 is installed. The roster's staleness check builds both
// again from TF2's files.

import type { MvmMissionDefinition } from "../../packages/game-data/src/mvm-missions";
import type {
	MvmRobotDefinition,
	MvmRobotLoadout,
} from "../../packages/game-data/src/mvm-robots";
import type { Bot } from "../popfile-bots";
import type { PopReader } from "../popfile-kv";
import {
	itemDefindex,
	type LoadoutSource,
	loadoutSlot,
	resolveLoadout,
} from "../robot-loadout";
import { type ClassId, TF_CLASSES } from "../tf-schema/classes";
import { buildRoster } from "./build";

/** One Item line, with the item and the loadout slot it takes. */
export interface PopfileItemLine {
	defindex: number;
	line: string;
	slot: string;
}

/** One ItemAttributes block, with the item it names (null when
 * items_game.txt has no item of that name). */
export interface PopfileItemAttributes {
	defindex: number | null;
	name: string;
	values: Readonly<Record<string, string>>;
}

/** The template lines of one loadout of a robot. */
export interface PopfileLoadoutLines {
	characterAttributes: Readonly<Record<string, string>>;
	classId: ClassId;
	itemAttributes: PopfileItemAttributes[];
	items: PopfileItemLine[];
	/** 0 for the main loadout, n for loadoutVariants[n - 1]. */
	variant: number;
	weaponRestrictions: string | null;
}

export interface PopfileRobotLines {
	id: string;
	loadouts: PopfileLoadoutLines[];
}

function classIdOf(bot: Bot): ClassId {
	const id = bot.className.toLowerCase().replace("heavyweapons", "heavy");
	const found = TF_CLASSES.find(([classId]) => classId === id);
	if (!found) {
		throw new Error(`${bot.name}: no class ${bot.className}`);
	}
	return found[0];
}

function linesOf(
	source: LoadoutSource,
	bot: Bot,
	variant: number
): PopfileLoadoutLines {
	const classId = classIdOf(bot);
	return {
		characterAttributes: bot.characterAttributes,
		classId,
		itemAttributes: Object.entries(bot.itemAttributes).map(([name, values]) => {
			const defindex = itemDefindex(source.schema, name);
			return {
				defindex: defindex === undefined ? null : Number(defindex),
				name,
				values,
			};
		}),
		items: bot.items.map((line) => {
			const defindex = itemDefindex(source.schema, line);
			if (!defindex) {
				throw new Error(`${bot.name}: items_game.txt has no item "${line}"`);
			}
			return {
				defindex: Number(defindex),
				line,
				slot: loadoutSlot(source, defindex, classId),
			};
		}),
		variant,
		weaponRestrictions: bot.weaponRestrictions,
	};
}

/** The roster, built as robot-roster.ts builds it, with the template lines
 * of each of its loadouts. */
export function buildRosterWithLines(
	missions: readonly Pick<MvmMissionDefinition, "id" | "popfile">[],
	read: PopReader,
	source: LoadoutSource
): { lines: PopfileRobotLines[]; rows: MvmRobotDefinition[] } {
	// The roster keeps the first loadout object resolved for each look, so
	// each one maps back to the bot whose template gave it.
	const botOf = new WeakMap<MvmRobotLoadout, Bot>();
	const rows = buildRoster(missions, read, (bot) => {
		const loadout = resolveLoadout(source, bot);
		botOf.set(loadout, bot);
		return loadout;
	});
	const lines = rows
		.filter((row) => row.loadout)
		.map((row) => ({
			id: row.id,
			loadouts: [
				row.loadout,
				...(row.loadoutVariants ?? []).map((each) => each.loadout),
			].map((loadout, variant) => {
				const bot = loadout ? botOf.get(loadout) : undefined;
				if (!bot) {
					throw new Error(`${row.id}: loadout ${variant} has no template`);
				}
				return linesOf(source, bot, variant);
			}),
		}));
	return { lines, rows };
}
