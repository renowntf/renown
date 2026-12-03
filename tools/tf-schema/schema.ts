// TF2's item schema and English strings, read from a game's tf folder: the
// two files a TF2 install keeps loose on disk, scripts/items/items_game.txt
// and resource/tf_english.txt. The weapon roster and the item catalog both
// start here.

import { readFileSync } from "node:fs";
import { join } from "node:path";

import { child, merge, type Node, parseKeyValues, text } from "./keyvalues";

export interface TfSchema {
	/** The items_game block. */
	game: Node;
	/** Every English string by its lower-case token, without the "#". */
	tokens: Node;
	/** A "#Token" (or "Token") in English, or undefined when TF2 has none. */
	localize: (token: string | undefined) => string | undefined;
	/** An item with its prefabs laid under it; the item's own keys win. */
	resolve: (item: Node) => Node;
	/** The item definitions by definition index (also a few named entries). */
	items: Node;
}

/** tf_english.txt is UTF-16 with a byte order mark; older copies are UTF-8. */
function readLanguageFile(path: string): string {
	const raw = readFileSync(path);
	return raw[0] === 0xff && raw[1] === 0xfe
		? raw.toString("utf16le")
		: raw.toString("utf8");
}

export function readTfSchema(tf: string): TfSchema {
	const game = child(
		parseKeyValues(
			readFileSync(join(tf, "scripts", "items", "items_game.txt"), "utf8"),
			false
		),
		"items_game"
	);
	if (!game) {
		throw new Error("items_game.txt has no items_game block");
	}
	const english = parseKeyValues(
		readLanguageFile(join(tf, "resource", "tf_english.txt")),
		true
	);
	const tokens = child(child(english, "lang"), "tokens") ?? {};

	const prefabs = child(game, "prefabs") ?? {};
	const resolvedPrefabs = new Map<string, Node>();
	const prefab = (name: string, depth: number): Node => {
		const hit = resolvedPrefabs.get(name);
		if (hit) {
			return hit;
		}
		const raw = child(prefabs, name.toLowerCase());
		const out = raw && depth < 12 ? resolveAt(raw, depth + 1) : {};
		resolvedPrefabs.set(name, out);
		return out;
	};
	const resolveAt = (node: Node, depth: number): Node => {
		let out: Node = {};
		for (const name of (text(node, "prefab") ?? "")
			.split(/\s+/)
			.filter(Boolean)) {
			out = merge(out, prefab(name, depth));
		}
		return merge(out, node);
	};

	return {
		game,
		items: child(game, "items") ?? {},
		localize: (token) => {
			if (!token) {
				return undefined;
			}
			const value = tokens[token.replace(/^#/, "").toLowerCase()];
			return typeof value === "string" ? value : undefined;
		},
		resolve: (item) => resolveAt(item, 0),
		tokens,
	};
}
