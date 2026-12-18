// Every showcase model file (#263) says which item it is, and the site finds
// it, with its still, from that item's key.

import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import {
	ACHIEVEMENTS,
	CLASS_MASTERY,
	parseShowcaseKey,
	SERVICE_BADGE_MAX_YEARS,
	type ShowcaseItem,
	SPELLS,
} from "@renown/game-data";

import {
	BADGE_MODEL_ROOT,
	badgeModelFile,
	badgeModelName,
	badgeStillFile,
} from "./badge-models";

const ROOT = join(import.meta.dir, "../../../../..");
const PUBLIC = "apps/web/public";
const listed = new Set(
	readFileSync(join(ROOT, "tools/tf-assets/manifest.txt"), "utf8")
		.split("\n")
		.map((line) => line.slice(66))
		.filter(Boolean)
);
const models = [...listed].filter(
	(path) =>
		path.startsWith(`${PUBLIC}${BADGE_MODEL_ROOT}/`) && path.endsWith(".glb")
);

/** The `extras.badge` of a GLB's root node. */
function keyOf(path: string): string {
	const bytes = readFileSync(join(ROOT, path));
	const length = bytes.readUInt32LE(12);
	const json = JSON.parse(bytes.subarray(20, 20 + length).toString()) as {
		nodes: { extras?: { badge?: string } }[];
		scenes: { nodes: number[] }[];
	};
	const root = json.scenes[0]?.nodes[0] ?? 0;
	return json.nodes[root]?.extras?.badge ?? "";
}

function shipped(item: ShowcaseItem): boolean {
	const name = badgeModelName(item);
	return (
		name !== null &&
		listed.has(`${PUBLIC}${badgeModelFile(name)}`) &&
		listed.has(`${PUBLIC}${badgeStillFile(name)}`)
	);
}

describe("showcase models", () => {
	test("every model is found from its own key, with its still", () => {
		expect(models.length).toBeGreaterThan(500);
		for (const path of models) {
			const key = keyOf(path);
			const item = parseShowcaseKey(key);
			expect(item, `${path}: ${key}`).not.toBeNull();
			const name = item ? badgeModelName(item) : null;
			expect(name ? `${PUBLIC}${badgeModelFile(name)}` : null).toBe(path);
			expect(listed.has(path.replace(/\.glb$/, ".webp")), path).toBe(true);
		}
	});

	test("every coin, mastery rank, seal, grade, service year and spell has one", () => {
		const missing: string[] = [];
		const check = (item: ShowcaseItem) => {
			if (!shipped(item)) {
				missing.push(JSON.stringify(item));
			}
		};
		for (const { id } of ACHIEVEMENTS) {
			for (const tier of [0, 1, 2, 3]) {
				check({ achievementId: id, kind: "coin", tier });
			}
		}
		for (const { id } of CLASS_MASTERY) {
			for (const rank of [1, 2, 3, 4, 5]) {
				check({ classId: id, kind: "mastery", rank });
			}
		}
		for (let level = 1; level <= 50; level++) {
			check({ kind: "collector", level });
		}
		for (const level of [1, 26, 51, 76]) {
			check({ kind: "grade", level });
		}
		for (let years = 1; years <= SERVICE_BADGE_MAX_YEARS; years++) {
			check({ kind: "service", years });
		}
		for (const { id } of SPELLS) {
			check({ kind: "spell", spellId: id });
		}
		expect(missing).toEqual([]);
	});

	test("every medal model is known by its badge", () => {
		const medals = models.filter((path) => path.includes("/medals/medal-"));
		expect(medals.length).toBeGreaterThan(30);
		for (const path of medals) {
			const badge = path.slice(path.lastIndexOf("/medal-") + 7, -4);
			const name = badgeModelName({ badge, kind: "medal" });
			expect(name ? `${PUBLIC}${badgeModelFile(name)}` : null).toBe(path);
		}
	});

	test("names follow the files", () => {
		expect(
			badgeModelName({ badge: "Mann Co. Headhunter", kind: "medal" })
		).toBe("medals/medal-mann-co-headhunter");
		expect(badgeModelName({ kind: "spell", spellId: "healing_aura" })).toBe(
			"book/spell-healing-aura"
		);
		expect(
			badgeModelName({ bossId: "halloween-skeleton-king", kind: "boss" })
		).toBe("book/boss-skeleton-king");
		expect(badgeModelName({ bossId: "tank", kind: "boss" })).toBeNull();
		expect(badgeModelName({ kind: "grade", level: 30 })).toBeNull();
		expect(badgeModelName({ badge: "Not A Medal", kind: "medal" })).toBeNull();
	});
});
