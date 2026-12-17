"use client";

// The signed-in merc's Australium bars in the top bar's purse, Renown's one
// currency: the live 3D gold bar and the balance. It opens the
// Mann Co. Store, where bars are spent, and the bar spins round as it does
// (currency-3d.tsx). The balance is the one the store and the cart read
// (cosmetics/my-cosmetics.ts), loaded once for all.

import { useCallback } from "react";

import { useMyCosmetics } from "../cosmetics/my-cosmetics";
import { Currency3D } from "../currency-3d/currency-3d";
import { formatNumber } from "../portal/shared";
import { barsLabel } from "../tf-backpack-art";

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
			className="rn-purse__bars"
			onClick={openStore}
			title="Australium bars: earned in play. Spend them on items and spells in the Mann Co. Store."
			type="button"
		>
			<Currency3D />
			{formatNumber(bars)}
			<small>{bars === 1 ? "bar" : "bars"}</small>
		</button>
	);
}
