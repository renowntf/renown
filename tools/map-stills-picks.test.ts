import { describe, expect, test } from "bun:test";

import { parsePick, stillsListFile, wikiImageUrl } from "./map-stills-picks";

describe("wikiImageUrl", () => {
	test("files a picture under the hashed folders of its name", () => {
		// md5("Mvm_isolation_rc1_01.jpg") starts with f4.
		expect(wikiImageUrl("Mvm_isolation_rc1_01.jpg")).toBe(
			"https://wiki.teamfortress.com/w/images/f/f4/Mvm_isolation_rc1_01.jpg"
		);
	});

	test("reads spaces as underscores, as the wiki does", () => {
		expect(wikiImageUrl("Mvm isolation rc1 01.jpg")).toBe(
			wikiImageUrl("Mvm_isolation_rc1_01.jpg")
		);
	});
});

describe("parsePick", () => {
	test("no entry takes the widest screenshot", () => {
		expect(parsePick("mvm_a", undefined)).toEqual({ kind: "auto" });
	});

	test("a number picks that screenshot", () => {
		expect(parsePick("mvm_a", 3)).toEqual({ kind: "shot", shot: 3 });
	});

	test("a screenshot number is a whole number from 1", () => {
		expect(() => parsePick("mvm_a", 0)).toThrow("starts at 1");
		expect(() => parsePick("mvm_a", 1.5)).toThrow("starts at 1");
	});

	test("render keeps the drawn still", () => {
		expect(parsePick("mvm_a", "render")).toEqual({ kind: "render" });
	});

	test("wiki: names a TF2 Wiki file and where it is", () => {
		expect(parsePick("mvm_a", "wiki:Mvm_isolation_rc1_01.jpg")).toEqual({
			file: "Mvm_isolation_rc1_01.jpg",
			kind: "wiki",
			url: "https://wiki.teamfortress.com/w/images/f/f4/Mvm_isolation_rc1_01.jpg",
		});
	});

	test("a wiki pick is a picture file", () => {
		expect(() => parsePick("mvm_a", "wiki:Mvm_isolation")).toThrow(
			".jpg or .png"
		);
	});

	test("a path picks a .webp under public/assets/maps", () => {
		expect(parsePick("mvm_a", "backgrounds/a-1.webp")).toEqual({
			kind: "path",
			path: "backgrounds/a-1.webp",
		});
	});

	test("a path stays inside public/assets/maps and is a .webp", () => {
		expect(() => parsePick("mvm_a", "../../secret.webp")).toThrow(
			"under public/assets/maps"
		);
		expect(() => parsePick("mvm_a", "backgrounds/a-1.png")).toThrow(
			"under public/assets/maps"
		);
	});
});

describe("stillsListFile", () => {
	test("lists the stills by map id with their sizes", () => {
		const file = stillsListFile([
			{ height: 1080, id: "mvm_b", width: 1920 },
			{ height: 1440, id: "mvm_a", width: 2560 },
		]);
		expect(file).toContain("export const MAP_STILLS");
		expect(file.indexOf("mvm_a:")).toBeLessThan(file.indexOf("mvm_b:"));
		expect(file).toContain("\tmvm_a: { height: 1440, width: 2560 },\n");
		expect(file).toContain("\tmvm_b: { height: 1080, width: 1920 },\n");
	});

	test("an empty list is still a valid module", () => {
		expect(stillsListFile([])).toContain("> = {\n\n};\n");
	});
});
