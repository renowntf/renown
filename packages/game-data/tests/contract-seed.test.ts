// The plugin's first-boot contract files hold exactly the rows game-data
// writes for them: no row the API does not know, none it lacks, no field
// that drifted (bun tools/generate-mvm-contract-seed.ts writes them).

import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { CONTRACTS, contractSeedFiles } from "../src/index";

const ROOT = join(import.meta.dir, "..", "..", "..");

function seedIds(text: string): string[] {
	return [...text.matchAll(/^ {4}"([^"]+)"$/gm)].map((match) => match[1] ?? "");
}

describe("contract seed files", () => {
	for (const [path, expected] of contractSeedFiles()) {
		test(`${path} is what game-data writes`, () => {
			const onDisk = readFileSync(join(ROOT, path), "utf8").replaceAll(
				"\r\n",
				"\n"
			);
			expect(seedIds(onDisk)).toEqual(seedIds(expected));
			expect(onDisk).toBe(expected);
		});
	}

	test("every built-in contract is in one seed file, once", () => {
		const ids = [...contractSeedFiles().values()].flatMap(seedIds);
		expect(new Set(ids).size).toBe(ids.length);
		const seeded = new Set(ids);
		expect(CONTRACTS.filter((contract) => !seeded.has(contract.id))).toEqual(
			[]
		);
	});
});
