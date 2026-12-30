// Which pose a merc is seen in, shared by the API and the site.
//
// A merc equips a pose (`pose-schadenfreude`). The animated upgrade of it
// (`pose-schadenfreude-animated`) is owned, never equipped: whoever owns it
// is seen moving in that pose. So a public look answers the upgrade's id in
// the pose slot, and a list or a stage needs to know nothing about what the
// merc owns. The merc's own answers keep the pose they equipped.

import { animatedPoses } from "./extras";

/** The animated upgrade of each pose, by the pose's id. */
const UPGRADES: ReadonlyMap<string, string> = new Map(
	animatedPoses.flatMap((item) =>
		item.requires ? [[item.requires, item.id] as const] : []
	)
);

const POSES: ReadonlyMap<string, string> = new Map(
	[...UPGRADES].map(([pose, upgrade]) => [upgrade, pose])
);

/** The upgrade that makes a pose move; undefined when there is none. */
export function animatedPoseId(poseId: string): string | undefined {
	return UPGRADES.get(poseId);
}

/** The pose behind an id in a public look, and whether it moves. */
export function poseOf(shownId: string): { animated: boolean; poseId: string } {
	const poseId = POSES.get(shownId);
	return poseId
		? { animated: true, poseId }
		: { animated: false, poseId: shownId };
}

/** The id others see for an equipped pose: its upgrade when it is owned. */
export function shownPose(poseId: string, owned: readonly string[]): string {
	const upgrade = animatedPoseId(poseId);
	return upgrade && owned.includes(upgrade) ? upgrade : poseId;
}

/** An equipped look as others see it. */
export function publicLook<T extends { pose?: string }>(
	equipped: T,
	owned: readonly string[]
): T {
	return equipped.pose
		? { ...equipped, pose: shownPose(equipped.pose, owned) }
		: equipped;
}
