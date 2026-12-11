// TF2's war paints (the game calls them paint kits), for the names of
// decorated weapons on the Loadout. Two things, both from Valve's files:
//
//   names   each war paint's name by its number, from
//           resource/tf_proto_obj_defs_english.txt (the key
//           "9_<number>_field { field_number: 2 }")
//   legacy  the war paint of each older decorated weapon (items 15000 to
//           15158), which is its own item with the war paint as a static
//           attribute in items_game.txt
//
// A war paint number TF2 keeps but never used reads "100: (Unused) Red Rock
// Roscoe" in the file; those are left out.

import { readFileSync } from "node:fs";
import { join } from "node:path";

import { child, type Node, text } from "../tf-schema/keyvalues";
import type { TfSchema } from "../tf-schema/schema";

export interface PaintKits {
	legacy: Record<string, number>;
	names: Record<string, string>;
}

const NAME = /"9_(\d+)_field \{ field_number: 2 \}"\s+"([^"]*)"/g;
const UNUSED = /^\d+:|\(Unused\)/;
const WHOLE = /^\d+$/;

/** The war paint names in tf_proto_obj_defs_english.txt, by number. */
export function paintKitNames(protoText: string): Record<string, string> {
	const names: Record<string, string> = {};
	for (const match of protoText.matchAll(NAME)) {
		const name = (match[2] as string).trim();
		if (name && !UNUSED.test(name)) {
			names[String(Number(match[1]))] = name;
		}
	}
	return names;
}

/** Each weapon item that is one war paint for good: its number by item. */
export function legacyPaintKits(
	schema: Pick<TfSchema, "items" | "resolve">
): Record<string, number> {
	const legacy: Record<string, number> = {};
	for (const [defindex, raw] of Object.entries(schema.items)) {
		if (!(WHOLE.test(defindex) && typeof raw === "object")) {
			continue;
		}
		const item = schema.resolve(raw as Node);
		const kit = text(child(item, "static_attrs"), "paintkit_proto_def_index");
		// The war paint items themselves (tools) are not weapons.
		if (kit && WHOLE.test(kit) && text(item, "item_class") !== "tool") {
			legacy[defindex] = Number(kit);
		}
	}
	return legacy;
}

/** The file is UTF-16 with a byte order mark, like tf_english.txt. */
function readProtoText(path: string): string {
	const raw = readFileSync(path);
	return raw[0] === 0xff && raw[1] === 0xfe
		? raw.toString("utf16le")
		: raw.toString("utf8");
}

export function readPaintKits(
	tf: string,
	schema: Pick<TfSchema, "items" | "resolve">
): PaintKits {
	return {
		legacy: legacyPaintKits(schema),
		names: paintKitNames(
			readProtoText(join(tf, "resource", "tf_proto_obj_defs_english.txt"))
		),
	};
}
