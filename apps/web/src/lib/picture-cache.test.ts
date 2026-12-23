import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { getPathMatch } from "next/dist/shared/lib/router/utils/path-match";

import {
	PICTURE_REWRITE,
	pictureEdgeRules,
	picturePath,
} from "./picture-cache";

let folder = "";

beforeEach(() => {
	folder = mkdtempSync(join(tmpdir(), "pictures-"));
	mkdirSync(join(folder, "assets"));
	writeFileSync(join(folder, "assets/a.png"), "one");
});

afterEach(() => rmSync(folder, { force: true, recursive: true }));

describe("the address of the resized pictures", () => {
	test("ends in an extension the edge keeps, and reaches the optimizer", () => {
		const path = picturePath(folder);
		expect(path).toMatch(/^\/pictures\/[0-9a-f]{12}\/picture\.webp$/);
		expect(getPathMatch(PICTURE_REWRITE.source)(path)).not.toBe(false);
		expect(PICTURE_REWRITE.destination).toBe("/_next/image");
	});

	test("changes when a picture changes under the same name, or its name does", () => {
		const before = picturePath(folder);
		writeFileSync(join(folder, "assets/a.png"), "two");
		const changed = picturePath(folder);
		expect(changed).not.toBe(before);
		writeFileSync(join(folder, "assets/b.png"), "two");
		expect(picturePath(folder)).not.toBe(changed);
	});

	test("stays when only other files change", () => {
		const before = picturePath(folder);
		writeFileSync(join(folder, "assets/model.glb"), "model");
		expect(picturePath(folder)).toBe(before);
	});

	test("a folder that is not there still gives an address", () => {
		expect(picturePath(join(folder, "none"))).toMatch(/^\/pictures\//);
	});
});

describe("what the edge must not keep", () => {
	const own = "/pictures/0123456789ab/picture.webp";
	const [notWebp, otherArt] = pictureEdgeRules(own);

	test("a picture for a browser that does not read WebP", () => {
		expect(notWebp?.missing?.[0]?.key).toBe("accept");
		const reads = new RegExp(`^${notWebp?.missing?.[0]?.value}$`);
		expect(reads.test("image/avif,image/webp,*/*;q=0.8")).toBe(true);
		expect(reads.test("*/*")).toBe(false);
	});

	test("another build's address, never this build's", () => {
		const match = getPathMatch(otherArt?.source ?? "");
		expect(match(own)).toBe(false);
		expect(match("/pictures/ffffffffffff/picture.webp")).not.toBe(false);
	});
});
