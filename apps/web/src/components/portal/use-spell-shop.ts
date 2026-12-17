"use client";

// The Store's spell imprints: buying a spell for a weapon slot with
// Australium bars through the API. The bars are the wallet
// (cosmetics/my-cosmetics.ts) and the owned spells live with the portal data
// (use-portal-data.ts); a purchase updates both.

import { env } from "@renown/env/web";
import {
	formatBars,
	type PortalSnapshot,
	type SpellShopItem,
	type WeaponSlot,
} from "@renown/game-data";
import type { Dispatch, SetStateAction } from "react";
import { toast } from "sonner";

import {
	reloadMyCosmetics,
	setMyBars,
	useMyCosmetics,
} from "../cosmetics/my-cosmetics";
import { failPurchaseFx, playPurchaseFx } from "../purchase/purchase-receipt";
import { playSound } from "../sound";
import { spellArt } from "./shared";

interface SpellShopOptions {
	/** Plays the refusal and returns true when there is no connection. */
	offlineRefusal: () => boolean;
	ownedSpellItems: ReadonlySet<string>;
	setOwnedSpellItems: Dispatch<SetStateAction<Set<string>>>;
	setSnapshot: Dispatch<SetStateAction<PortalSnapshot>>;
	/** Signed in and online: the wallet can be read. */
	walletOpen: boolean;
}

type PurchaseAnswer = {
	bars?: number;
	error?: string;
	ownedSpellItems?: string[];
} | null;

export function useSpellShop({
	offlineRefusal,
	ownedSpellItems,
	setOwnedSpellItems,
	setSnapshot,
	walletOpen,
}: SpellShopOptions) {
	const { answer } = useMyCosmetics(walletOpen);
	const bars = answer.status === "ready" ? answer.data.bars : null;

	async function buySpell(item: SpellShopItem, slot: WeaponSlot) {
		if (ownedSpellItems.has(item.id) || offlineRefusal()) {
			return;
		}
		if (bars !== null && bars < item.costBars) {
			playSound("locked");
			toast.error(`You need ${formatBars(item.costBars)}`);
			return;
		}
		try {
			const response = await fetch(
				new URL("/api/renown/spell-shop/purchase", env.NEXT_PUBLIC_SERVER_URL),
				{
					body: JSON.stringify({ itemId: item.id, slot }),
					credentials: "include",
					headers: { "Content-Type": "application/json" },
					method: "POST",
				}
			);
			const result = (await response
				.json()
				.catch(() => null)) as PurchaseAnswer;
			if (!response.ok || typeof result?.bars !== "number") {
				if (response.status === 409) {
					reloadMyCosmetics();
				}
				throw new Error(
					result?.error ?? "Sign in with Steam to keep this spell"
				);
			}
			const owned = result.ownedSpellItems ?? [item.id];
			setMyBars(result.bars);
			setOwnedSpellItems(new Set(owned));
			setSnapshot((current) => ({
				...current,
				profile: { ...current.profile, ownedSpellItems: owned },
			}));
			playPurchaseFx({
				balance: result.bars,
				currency: "bars",
				detail: "Put it on a weapon in game",
				image: spellArt(item.spellId),
				item: item.label,
				price: item.costBars,
				target: "loadout",
			});
			toast.success(`${item.label} is yours. Put it on a weapon in game.`);
		} catch (error) {
			failPurchaseFx();
			toast.error(
				error instanceof Error ? error.message : "Could not save this spell"
			);
		}
	}

	return { buySpell };
}
