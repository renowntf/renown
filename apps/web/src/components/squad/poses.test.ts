import { describe, expect, test } from "bun:test";
import { COSMETIC_CATALOG, TF_CLASS_IDS } from "@renown/game-data";

import { poseFile, posePlay, poseTime } from "./poses";

const POSES = COSMETIC_CATALOG.filter((item) => item.kind === "pose").map(
	(item) => item.id
);

describe("poseFile", () => {
	test("names the class's own file, and none for how he stands anyway", () => {
		expect(poseFile("pose-schadenfreude", "heavy")).toBe(
			"/assets/renown/taunts/heavy/laugh.glb"
		);
		expect(poseFile("pose-loadout-idle", "heavy")).toBeUndefined();
		expect(poseFile(undefined, "heavy")).toBeUndefined();
	});
});

describe("posePlay", () => {
	test("every pose of the catalog plays on every class, still and moving", () => {
		for (const classId of TF_CLASS_IDS) {
			for (const id of POSES) {
				const moving = posePlay(`${id}-animated`, classId);
				expect(moving?.animated).toBe(true);
				if (id === "pose-loadout-idle") {
					// The merc stands so already.
					expect(posePlay(id, classId)).toBeNull();
					expect(moving?.clip).toBe("idle");
					continue;
				}
				const still = posePlay(id, classId);
				expect(still?.animated).toBe(false);
				expect(still?.file).toBe(moving?.file as string);
				expect(still?.still).toBeGreaterThan(0);
				expect(still?.still).toBeLessThan(1);
			}
		}
	});

	test("no pose and an unknown one stand as before", () => {
		expect(posePlay(undefined, "scout")).toBeNull();
		expect(posePlay("pose-from-the-future", "scout")).toBeNull();
	});
});

describe("poseTime", () => {
	const at = (id: string, classId: string, elapsed: number, duration = 4) => {
		const play = posePlay(id, classId);
		if (!play) {
			throw new Error(`no play for ${id}`);
		}
		return poseTime(play, duration, elapsed);
	};

	test("a still pose never moves", () => {
		expect(at("pose-schadenfreude", "medic", 0)).toBe(2);
		expect(at("pose-schadenfreude", "medic", 99)).toBe(2);
	});

	test("a laugh goes round from its still moment", () => {
		expect(at("pose-schadenfreude-animated", "medic", 0)).toBe(2);
		expect(at("pose-schadenfreude-animated", "medic", 1)).toBe(3);
		expect(at("pose-schadenfreude-animated", "medic", 2.5)).toBeCloseTo(0.5);
	});

	test("a partner taunt sways inside its part, with no jump", () => {
		let before = at("pose-square-dance-animated", "spy", 0);
		expect(before).toBeCloseTo(1.6);
		let furthest = 0;
		for (let step = 1; step < 600; step += 1) {
			const now = at("pose-square-dance-animated", "spy", step / 30);
			expect(now).toBeGreaterThanOrEqual(1.6 - 1e-9);
			expect(now).toBeLessThanOrEqual(4 + 1e-9);
			expect(Math.abs(now - before)).toBeLessThan(0.04);
			furthest = Math.max(furthest, now);
			before = now;
		}
		expect(furthest).toBeCloseTo(4, 1);
	});

	test("a clip with no length stands at its start", () => {
		expect(at("pose-victory-animated", "soldier", 3, 0)).toBe(0);
	});
});
