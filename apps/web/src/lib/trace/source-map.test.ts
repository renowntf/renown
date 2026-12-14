import { describe, expect, test } from "bun:test";

import {
	cleanSource,
	decodeVlq,
	lookUp,
	parseStack,
	readableStack,
	type SourceMap,
} from "./source-map";

const BASE64 =
	"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

/** The VLQ text of some numbers, as a bundler writes it. */
function encode(values: number[]): string {
	let text = "";
	for (const value of values) {
		let rest = value < 0 ? (-value << 1) | 1 : value << 1;
		do {
			let digit = rest & 31;
			rest >>>= 5;
			if (rest > 0) {
				digit |= 32;
			}
			text += BASE64[digit];
		} while (rest > 0);
	}
	return text;
}

// Built line 1: column 0 is src/a.ts 1:1; column 10 is src/b.tsx 5:3, named
// "crash". Built line 2: column 4 is src/b.tsx 6:3.
const MAP: SourceMap = {
	mappings: `${encode([0, 0, 0, 0])},${encode([10, 1, 4, 2, 0])};${encode([4, 0, 1, 0])}`,
	names: ["crash"],
	sources: ["webpack://_N_E/./src/a.ts", "webpack://_N_E/./src/b.tsx?3f1a"],
};

describe("Source maps", () => {
	test("decode VLQ numbers, negative and long ones too", () => {
		expect(decodeVlq(encode([0, -3, 17, 1000]))).toEqual([0, -3, 17, 1000]);
	});

	test("find the source place of a built line and column", () => {
		expect(lookUp(MAP, 1, 1)).toEqual({
			column: 1,
			line: 1,
			name: null,
			source: "src/a.ts",
		});
		expect(lookUp(MAP, 1, 15)).toEqual({
			column: 3,
			line: 5,
			name: "crash",
			source: "src/b.tsx",
		});
		expect(lookUp(MAP, 2, 9)?.line).toBe(6);
		expect(lookUp(MAP, 3, 1)).toBeNull();
	});

	test("clean webpack source names", () => {
		expect(cleanSource("webpack://_N_E/./src/app/page.tsx?1a2b")).toBe(
			"src/app/page.tsx"
		);
	});

	test("read Chrome and Safari stacks", () => {
		const frames = parseStack(
			"TypeError: x is undefined\n    at crash (https://renown.tf/_next/static/chunks/a.js:1:15)\n    at https://renown.tf/_next/static/chunks/b.js:2:5\nboom@https://renown.tf/_next/static/chunks/c.js:1:3"
		);
		expect(frames).toEqual([
			{
				column: 15,
				fn: "crash",
				line: 1,
				url: "https://renown.tf/_next/static/chunks/a.js",
			},
			{
				column: 5,
				fn: null,
				line: 2,
				url: "https://renown.tf/_next/static/chunks/b.js",
			},
			{
				column: 3,
				fn: "boom",
				line: 1,
				url: "https://renown.tf/_next/static/chunks/c.js",
			},
		]);
	});

	test("map the site's own frames and leave the rest", async () => {
		const asked: string[] = [];
		const stack = [
			"Error: boom",
			"    at x (https://renown.tf/_next/static/chunks/a.js:1:15)",
			"    at y (https://other.site/app.js:1:1)",
			"    at z (https://renown.tf/_next/static/chunks/gone.js:1:1)",
		].join("\n");
		const text = await readableStack(stack, "https://renown.tf", (url) => {
			asked.push(url);
			return Promise.resolve(url.endsWith("a.js.map") ? MAP : null);
		});
		expect(text.split("\n")).toEqual([
			"at crash (src/b.tsx:5:3)",
			"at y (https://other.site/app.js:1:1)",
			"at z (https://renown.tf/_next/static/chunks/gone.js:1:1) [no map]",
		]);
		expect(asked).toEqual([
			"https://renown.tf/_next/static/chunks/a.js.map",
			"https://renown.tf/_next/static/chunks/gone.js.map",
		]);
	});
});
