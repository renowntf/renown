// What a pose's animated upgrade offers you (pose-upgrade.tsx): buy it, buy
// the pose first, play for it, or it is yours. No React here, so it can be
// tested on its own.

import { animatedPoseId } from "@renown/game-data";

import type { CosmeticSource, CosmeticsMe } from "../cosmetics/types";

export type PoseUpgradeState =
	| { kind: "buy"; price: number; upgradeId: string }
	/** Not sold: how it is earned. */
	| { how: string; kind: "earned" }
	/** The pose itself is not yours yet, or nobody is signed in. */
	| { kind: "pose-first"; price: number }
	| { kind: "short"; missing: number; price: number }
	| { kind: "yours" };

/** Null for a pose with no upgrade, and until the Catalog has answered. */
export function poseUpgradeState(
	poseId: string,
	sources: ReadonlyMap<string, CosmeticSource>,
	me: Pick<CosmeticsMe, "bars" | "owned"> | null
): PoseUpgradeState | null {
	const upgradeId = animatedPoseId(poseId);
	const source = upgradeId ? sources.get(upgradeId) : undefined;
	if (!(upgradeId && source)) {
		return null;
	}
	if (source.kind === "free" || me?.owned.includes(upgradeId)) {
		return { kind: "yours" };
	}
	if (source.kind === "earned") {
		return { how: source.how, kind: "earned" };
	}
	const price = source.bars;
	if (!me?.owned.includes(poseId)) {
		return { kind: "pose-first", price };
	}
	return price > me.bars
		? { kind: "short", missing: price - me.bars, price }
		: { kind: "buy", price, upgradeId };
}
