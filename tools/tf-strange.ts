// Builds the tables the Loadout item card needs to read a Strange item the
// way TF2's own card does, from TF2's item schema and English strings:
//
//   - the kill eater score types (kill_eater_score_types): what a Strange
//     counter or Strange part counts ("Kills", "Robots Destroyed"), and the
//     rank ladder its count climbs when it is not the usual one;
//   - the rank ladders (item_levels): KillEaterRank ("Strange" at 0 up to
//     "Hale's Own" at 8500) and the few others, such as the Holiday Punch's;
//   - each item's type name (item_type_name, prefabs followed): TF2's card
//     puts it after the rank, "Hale's Own Rocket Launcher - Kills: 8,500",
//     and a Direct Hit's type is "Rocket Launcher".
//
// The output is packages/game-data/src/tf-strange.generated.ts.
//
//   bun tools/tf-strange.ts [<tf folder>]
//   bunx biome format --write packages/game-data/src/tf-strange.generated.ts
//
// <tf folder> is a TF2 install's tf/ (scripts/items/items_game.txt and
// resource/tf_english.txt). Names come from Valve's files; nothing here is
// made up.

import { writeFileSync } from "node:fs";
import { join } from "node:path";

import { child, text } from "./tf-schema/keyvalues";
import { readTfSchema, type TfSchema } from "./tf-schema/schema";

const DEFAULT_TF = "E:\\SteamLibrary\\steamapps\\common\\Team Fortress 2\\tf";
const DEFAULT_LADDER = "KillEaterRank";
const NUMBER = /^\d+$/;

// A rank's name is the string "<ladder><level>", except for one ladder whose
// strings tf_english.txt keeps under another root.
const RANK_STRINGS: Readonly<Record<string, string>> = {
	KillEater_RobotsKilledRank: "KillEater_RobotKillsRank",
};

/** Object keys in the order the linter keeps them: letter by letter, case
 * aside, and a capital before the same letter in lower case ("RIFT" before
 * "Riding", "Parka" before "PDA"). */
function byKey(a: string, b: string): number {
	for (let index = 0; index < Math.min(a.length, b.length); index += 1) {
		const left = a[index] ?? "";
		const right = b[index] ?? "";
		if (left === right) {
			continue;
		}
		const lower = left.toLowerCase();
		const otherLower = right.toLowerCase();
		if (lower !== otherLower) {
			return lower < otherLower ? -1 : 1;
		}
		return left < right ? -1 : 1;
	}
	return a.length - b.length;
}

interface Rank {
	from: number;
	name: string;
}

/** One ladder's ranks: rank i holds from the score that ends rank i - 1. */
function readLadder(schema: TfSchema, ladder: string): Rank[] {
	const levels = child(child(schema.game, "item_levels"), ladder.toLowerCase());
	const root = RANK_STRINGS[ladder] ?? ladder;
	const ranks: Rank[] = [];
	let from = 0;
	for (const [index, level] of Object.entries(levels ?? {})) {
		if (typeof level !== "object") {
			continue;
		}
		const name = schema.localize(`${root}${index}`);
		if (!name) {
			throw new Error(`tf_english.txt has no name for ${root}${index}`);
		}
		ranks.push({ from, name });
		from = Number(text(level, "score") ?? "");
	}
	return ranks;
}

/** Score types by id: English name, and the ladder when not KillEaterRank. */
function readScoreTypes(
	schema: TfSchema
): Record<string, { ladder?: string; name: string }> {
	const types = child(schema.game, "kill_eater_score_types") ?? {};
	const out: Record<string, { ladder?: string; name: string }> = {};
	for (const [id, raw] of Object.entries(types)) {
		if (!(NUMBER.test(id) && typeof raw === "object")) {
			continue;
		}
		const name = schema.localize(text(raw, "type_name"));
		if (!name) {
			continue;
		}
		const ladder = text(raw, "level_data");
		out[id] = ladder && ladder !== DEFAULT_LADDER ? { ladder, name } : { name };
	}
	return out;
}

// The item slots a loadout shows (TF_LOADOUT_POSITIONS): weapons and
// cosmetics. Taunts, tools, crates, bundles and paints are never worn.
const WORN_SLOTS = new Set([
	"primary",
	"secondary",
	"melee",
	"pda",
	"pda2",
	"building",
	"head",
	"misc",
]);

/** A sorted list as runs: a lone index, or [first, last] for three or more
 * in a row (the tournament medals come in long runs). */
function runs(sorted: readonly number[]): (number | [number, number])[] {
	const out: (number | [number, number])[] = [];
	let start = 0;
	for (let index = 1; index <= sorted.length; index += 1) {
		if (
			index < sorted.length &&
			sorted[index] === (sorted[index - 1] ?? 0) + 1
		) {
			continue;
		}
		const first = sorted[start] ?? 0;
		const last = sorted[index - 1] ?? 0;
		if (last - first >= 2) {
			out.push([first, last]);
		} else {
			for (let id = first; id <= last; id += 1) {
				out.push(id);
			}
		}
		start = index;
	}
	return out;
}

/** The worn items' definition indexes, by their English item type name. */
function readItemTypes(
	schema: TfSchema
): Record<string, (number | [number, number])[]> {
	const byType = new Map<string, number[]>();
	for (const [defindex, raw] of Object.entries(schema.items)) {
		if (!(NUMBER.test(defindex) && typeof raw === "object")) {
			continue;
		}
		const item = schema.resolve(raw);
		const type = schema.localize(text(item, "item_type_name"));
		if (!(type && WORN_SLOTS.has(text(item, "item_slot") ?? ""))) {
			continue;
		}
		const list = byType.get(type) ?? [];
		list.push(Number(defindex));
		byType.set(type, list);
	}
	const out: Record<string, (number | [number, number])[]> = {};
	for (const type of [...byType.keys()].sort(byKey)) {
		out[type] = runs((byType.get(type) ?? []).sort((a, b) => a - b));
	}
	return out;
}

const tf = process.argv[2] ?? DEFAULT_TF;
const tfSchema = readTfSchema(tf);
const scoreTypes = readScoreTypes(tfSchema);
const ladderNames = new Set([DEFAULT_LADDER]);
for (const type of Object.values(scoreTypes)) {
	if (type.ladder) {
		ladderNames.add(type.ladder);
	}
}
const ladders: Record<string, Rank[]> = {};
for (const ladder of [...ladderNames].sort(byKey)) {
	const ranks = readLadder(tfSchema, ladder);
	if (ranks.length === 0) {
		throw new Error(`items_game.txt has no ranks for ${ladder}`);
	}
	ladders[ladder] = ranks;
}
for (const type of Object.values(scoreTypes)) {
	if (type.ladder && !ladders[type.ladder]) {
		type.ladder = undefined;
	}
}
const itemTypes = readItemTypes(tfSchema);

// A JSON string or a number of five digits or more, and the places in such a
// number where a thousands separator goes.
const LONG_NUMBER = /"(?:[^"\\]|\\.)*"|\d{5,}/g;
const THOUSANDS = /\B(?=(\d{3})+$)/g;

/** JSON as TypeScript source, with the thousands separators the linter asks
 * of a long number (30_000). Strings are left as they are. */
function literal(value: unknown, indent?: string): string {
	return JSON.stringify(value, null, indent).replace(LONG_NUMBER, (token) =>
		token.startsWith('"') ? token : token.replace(THOUSANDS, "_")
	);
}

const source = `// Generated by tools/tf-strange.ts from TF2's item schema
// (scripts/items/items_game.txt) and its English strings (tf_english.txt).
// Do not edit by hand: run the tool again.

import type { Tf2StrangeRank } from "./weapon-mastery";

/** What a Strange counter counts, by TF2's kill eater score type id, and
 * the rank ladder its count climbs when it is not ${DEFAULT_LADDER}. */
export const TF2_KILL_EATER_TYPES: Readonly<
	Record<number, { ladder?: string; name: string }>
> = ${literal(scoreTypes, "\t")};

/** TF2's Strange rank ladders: a count at or above \`from\` wears that name. */
export const TF2_STRANGE_LADDERS: Readonly<
	Record<string, readonly Tf2StrangeRank[]>
> = ${literal(ladders, "\t")};

/** The worn items' definition indexes by the item type TF2's card names: a
 * lone index, or [first, last] for a run. */
export const TF2_ITEM_TYPES: Readonly<
	Record<string, readonly (number | readonly [number, number])[]>
> = ${literal(itemTypes)};
`;

const out = join(
	import.meta.dir,
	"../packages/game-data/src/tf-strange.generated.ts"
);
writeFileSync(out, source);
console.log(
	`tf-strange: ${Object.keys(scoreTypes).length} score types, ${Object.keys(ladders).length} ladders, ${Object.keys(itemTypes).length} item types`
);
