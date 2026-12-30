"use client";

// "Make it move" on a pose in the Locker and the Store: its animated upgrade,
// which plays the pose as a loop on your profile and in the lobby. It is
// bought here with Australium bars once the pose is yours, or earned
// (pose-upgrade-state.ts). It has no slot of its own: whoever owns it is seen
// moving whenever they wear the pose.

import { type MouseEvent, useState } from "react";

import { useCatalogSources } from "../cosmetics/catalog-store";
import { notBoughtWords } from "../cosmetics/me-words";
import { type BuyAnswer, useMyCosmetics } from "../cosmetics/my-cosmetics";
import type { CosmeticItem } from "../cosmetics/types";
import { failPurchaseFx, playPurchaseFx } from "../purchase/purchase-receipt";
import { BarAmount, barsLabel } from "../tf-backpack-art";
import { poseUpgradeState } from "./pose-upgrade-state";

import "../../styles/locker/pose.css";

export function PoseUpgrade({
	authenticated,
	item,
}: {
	authenticated: boolean;
	item: CosmeticItem;
}) {
	const { answer, buy } = useMyCosmetics(authenticated);
	const sources = useCatalogSources();
	const [busy, setBusy] = useState(false);
	const [failed, setFailed] = useState<Exclude<BuyAnswer, "bought"> | null>(
		null
	);
	const me = answer.status === "ready" ? answer.data : null;
	const state = poseUpgradeState(item.id, sources, me);
	if (!state) {
		return null;
	}

	async function order(event: MouseEvent<HTMLButtonElement>) {
		if (state?.kind !== "buy" || !me || busy) {
			return;
		}
		const button = event.currentTarget;
		const { price, upgradeId } = state;
		const before = me.bars;
		setBusy(true);
		setFailed(null);
		const answered = await buy(upgradeId);
		setBusy(false);
		if (answered !== "bought") {
			failPurchaseFx(button);
			setFailed(answered);
			return;
		}
		playPurchaseFx({
			balance: Math.max(0, before - price),
			currency: "bars",
			detail: "Animated pose",
			from: button,
			image: null,
			item: `${item.name} (animated)`,
			price,
			target: "loadout",
		});
	}

	return (
		<section aria-label="Animated upgrade" className="ps-upgrade">
			<h4>Make it move</h4>
			{state.kind === "yours" ? (
				<p>
					Yours. Your merc moves in this pose on your profile and in the lobby.
				</p>
			) : null}
			{state.kind === "earned" ? (
				<p>Your merc moves in this pose. Earned by: {state.how}</p>
			) : null}
			{state.kind === "pose-first" ? (
				<p>
					Once the pose is yours, it can play as a loop for{" "}
					<BarAmount amount={state.price} /> more.
				</p>
			) : null}
			{state.kind === "buy" || state.kind === "short" ? (
				<>
					<p>It plays as a loop on your profile and in the lobby.</p>
					<button
						className="rn-btn rn-btn--sm rn-btn--go"
						data-sound="cart"
						disabled={busy || state.kind === "short"}
						onClick={order}
						type="button"
					>
						Buy for <BarAmount amount={state.price} />
					</button>
				</>
			) : null}
			{state.kind === "short" ? (
				<small>You need {barsLabel(state.missing)} more</small>
			) : null}
			{failed ? <p role="status">{notBoughtWords(failed)}</p> : null}
		</section>
	);
}
