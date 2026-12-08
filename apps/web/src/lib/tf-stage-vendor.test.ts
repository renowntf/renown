// The vendored titan.tf stage (lib/tf-stage) is hype's packages/tf-stage
// byte for byte: a file edited here, added here or left out fails the test.
// Change the stage in hype, then run tools/tf-stage-sync.ts.

import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import {
	moduleClosure,
	readManifest,
	SOURCE_PATH,
	SOURCE_REPO,
	textHash,
	VENDOR_DIR,
	vendoredFiles,
} from "./tf-stage-renown/vendor";

const manifest = readManifest();
const COMMIT = /^[0-9a-f]{40}$/;

describe("vendored tf-stage", () => {
	test("names the hype commit it was copied from", () => {
		expect(manifest.source).toBe(SOURCE_REPO);
		expect(manifest.path).toBe(SOURCE_PATH);
		expect(manifest.commit).toMatch(COMMIT);
	});

	test("every file matches its sha256 in the manifest", () => {
		const changed = Object.entries(manifest.files).filter(
			([name, hash]) =>
				textHash(readFileSync(join(VENDOR_DIR, name), "utf8")) !== hash
		);
		expect(changed.map(([name]) => name)).toEqual([]);
	});

	test("holds exactly the files in the manifest", () => {
		expect(vendoredFiles()).toEqual(Object.keys(manifest.files).sort());
	});

	test("holds every file its modules import, and no other", () => {
		expect([...moduleClosure(VENDOR_DIR).keys()].sort()).toEqual(
			Object.keys(manifest.files).sort()
		);
	});
});
