import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const CONFIG = readFileSync(
	join(
		import.meta.dir,
		"../game/tf/addons/sourcemod/configs/renown_callouts.cfg"
	),
	"utf8"
);

/** The quoted words and braces of a KeyValues file, without comments. */
function tokens(text: string): string[] {
	return text.replace(/\/\/.*$/gm, "").match(/"[^"]*"|[{}]/g) ?? [];
}

/** Every place as "map > name", with the one line that says where it is. */
function places(text: string) {
	const found: { map: string; name: string; key: string; value: string }[] = [];
	const path: string[] = [];
	let word: string | undefined;
	for (const token of tokens(text)) {
		if (token === "{") {
			path.push(word ?? "");
			word = undefined;
		} else if (token === "}") {
			path.pop();
		} else if (word === undefined) {
			word = token.slice(1, -1);
		} else {
			const [, map = "", name = ""] = path;
			found.push({ map, name, key: word, value: token.slice(1, -1) });
			word = undefined;
		}
	}
	expect(path).toEqual([]);
	return found;
}

describe("configs/renown_callouts.cfg", () => {
	test("each place has a short name and says where it is once", () => {
		const list = places(CONFIG);
		expect(list.length).toBeGreaterThan(0);
		for (const { map, name, key, value } of list) {
			expect(map).toMatch(/^[a-z0-9_]+$/);
			expect(name).toMatch(/^[^|"]{1,24}$/);
			expect(["entity", "origin"]).toContain(key);
			expect(value).toMatch(
				key === "origin" ? /^-?[\d.]+ -?[\d.]+ -?[\d.]+$/ : /^\w+$/
			);
		}
		const names = list.map(({ map, name }) => `${map} > ${name}`);
		expect(new Set(names).size).toBe(names.length);
	});
});
