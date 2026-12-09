import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";

import { STOP_MAPS } from "./aot-facts-more";
import { AotMission } from "./aot-mission";

// The ticket stub reads each wave out to a screen reader. Bone Shaker's last
// wave is one boss, which once read "1 robots".

const ONE_BOSS_WAVE = /Wave 8: 1 robot(?!s)/;
const ONE_ROBOTS = /(^|\D)1 robots/;

function text(stopId: string): string {
	return renderToStaticMarkup(<AotMission stopId={stopId} />)
		.replaceAll(/<[^>]+>/g, "")
		.replaceAll(/\s+/g, " ");
}

describe("AOT ticket stub", () => {
	test("a wave of one robot says robot", () => {
		expect(text("foundry")).toMatch(ONE_BOSS_WAVE);
	});

	test("no stub says 1 robots", () => {
		for (const stopId of Object.keys(STOP_MAPS)) {
			expect(text(stopId)).not.toMatch(ONE_ROBOTS);
		}
	});
});
