"use client";

// The signed-in merc's Australium bars in the top bar's purse, beside the
// ducks and the shards: the still of the 3D gold bar and the balance. It
// opens the Mann Co. Store, where bars are spent. The balance is the one the
// store and the cart read (cosmetics/my-cosmetics.ts), loaded once for all.

import Image from "next/image";
import { useCallback } from "react";

import { useMyCosmetics } from "../cosmetics/my-cosmetics";
import { formatNumber } from "../portal/shared";
import { BAR_ART, barsLabel } from "../tf-backpack-art";

export function PurseBars({
	enabled,
	onOpenTab,
}: {
	/** Signed in and online: the balance can be read. */
	enabled: boolean;
	/** The portal's tab switch; the purse only ever opens the Store. */
	onOpenTab: (tab: "shop") => void;
}) {
	const { answer } = useMyCosmetics(enabled);
	const openStore = useCallback(() => onOpenTab("shop"), [onOpenTab]);
	if (answer.status !== "ready") {
		return null;
	}
	const { bars } = answer.data;
	return (
		<button
			aria-label={`${barsLabel(bars)}. Open the Store`}
			onClick={openStore}
			title="Australium bars: earned in play. Spend them in the Mann Co. Store."
			type="button"
		>
			<Image alt="" height={24} src={BAR_ART} unoptimized width={34} />
			{formatNumber(bars)}
			<small>{bars === 1 ? "bar" : "bars"}</small>
		</button>
	);
}
