import { describe, expect, test } from "bun:test";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

import { ROBOT_HEAD_KINDS, TIMER_CATEGORY_LABELS } from "../src/index";

// Numbers the docs name in a sentence, counted here from the game data, so a
// changed roster or a new board cannot leave a page behind.

const DOCS = join(import.meta.dir, "../../../apps/fumadocs/content/docs");
const page = (name: string) => readFile(join(DOCS, `${name}.mdx`), "utf8");

describe("The numbers of the docs", () => {
	test("Robot heads counts every size of head", async () => {
		const count = (size: string) =>
			ROBOT_HEAD_KINDS.filter((head) => head.size === size).length;
		const text = await page("robot-heads");
		expect(text).toContain(`["Kinds", "${ROBOT_HEAD_KINDS.length}"]`);
		expect(text).toContain(
			`${ROBOT_HEAD_KINDS.length} kinds in the stock missions`
		);
		expect(text).toContain(
			`${count("boss")} bosses, ${count("giant")} giants, ${count("robot")} robots and the Sentry Buster`
		);
	});

	test("Timed runs names every squad board", async () => {
		const text = await page("timed-runs");
		const labels = Object.values(TIMER_CATEGORY_LABELS);
		expect(text).toContain(`["Squad boards", "${labels.length}"]`);
		for (const label of labels) {
			expect(text).toContain(`["${label}", `);
		}
	});
});
