import { describe, expect, test } from "bun:test";

import { COSMETIC_CATALOG } from "../cosmetics";
import { animatedPoseId, poseOf, publicLook, shownPose } from "./poses";

describe("poses and their animated upgrades", () => {
	test("every pose in the catalog has one upgrade, and it leads back", () => {
		const poses = COSMETIC_CATALOG.filter((item) => item.kind === "pose");
		expect(poses.length).toBeGreaterThan(0);
		for (const pose of poses) {
			const upgrade = animatedPoseId(pose.id);
			expect(upgrade).toBe(`${pose.id}-animated`);
			expect(COSMETIC_CATALOG.some((item) => item.id === upgrade)).toBe(true);
			expect(poseOf(upgrade ?? "")).toEqual({
				animated: true,
				poseId: pose.id,
			});
			expect(poseOf(pose.id)).toEqual({ animated: false, poseId: pose.id });
		}
	});

	test("a pose moves only for who owns its own upgrade", () => {
		expect(shownPose("pose-high-five", ["pose-high-five"])).toBe(
			"pose-high-five"
		);
		expect(
			shownPose("pose-high-five", ["pose-high-five", "pose-victory-animated"])
		).toBe("pose-high-five");
		expect(shownPose("pose-high-five", ["pose-high-five-animated"])).toBe(
			"pose-high-five-animated"
		);
	});

	test("a public look changes the pose slot alone", () => {
		const owned = ["pose-victory", "pose-victory-animated"];
		const look = { banner: "banner-example", pose: "pose-victory" };
		expect(publicLook(look, owned)).toEqual({
			banner: "banner-example",
			pose: "pose-victory-animated",
		});
		const bare: { banner: string; pose?: string } = { banner: "b" };
		expect(publicLook(bare, owned)).toEqual({ banner: "b" });
	});
});
