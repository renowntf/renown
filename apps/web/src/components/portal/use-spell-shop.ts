"use client";

// The Store's spell imprints: the weapon slot picked, and buying a spell with
// Spell Shards through the API. The balance and the owned spells live with the
// portal data (use-portal-data.ts); a purchase updates both.

import { env } from "@renown/env/web";
import type {
	PortalSnapshot,
	SpellShopItem,
	WeaponSlot,
} from "@renown/game-data";
import { type Dispatch, type SetStateAction, useState } from "react";
import { toast } from "sonner";

import { failPurchaseFx, playPurchaseFx } from "../purchase/purchase-receipt";
import { playSound } from "../sound";
import { spellArt } from "./shared";

interface SpellShopOptions {
	/** Plays the refusal and returns true when there is no connection. */
	offlineRefusal: () => boolean;
	ownedSpellItems: ReadonlySet<string>;
	setOwnedSpellItems: Dispatch<SetStateAction<Set<string>>>;
	setSnapshot: Dispatch<SetStateAction<PortalSnapshot>>;
	setSpellShards: Dispatch<SetStateAction<number>>;
	spellShards: number;
}

type PurchaseAnswer = {
	error?: string;
	ownedSpellItems?: string[];
	spellShards?: number;
} | null;

export function useSpellShop({
	offlineRefusal,
	ownedSpellItems,
	setOwnedSpellItems,
	setSnapshot,
	setSpellShards,
	spellShards,
}: SpellShopOptions) {
	const [spellSlot, setSpellSlot] = useState<WeaponSlot>("primary");

	async function buySpell(item: SpellShopItem, slot: WeaponSlot) {
		if (ownedSpellItems.has(item.id) || offlineRefusal()) {
			return;
		}
		if (spellShards < item.costSpellShards) {
			playSound("locked");
			toast.error(`You need ${item.costSpellShards} Spell Shards`);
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
			if (!response.ok || typeof result?.spellShards !== "number") {
				throw new Error(
					result?.error ?? "Sign in with Steam to keep this spell"
				);
			}
			setSpellShards(result.spellShards);
			setOwnedSpellItems(new Set(result.ownedSpellItems ?? [item.id]));
			setSnapshot((current) => ({
				...current,
				profile: {
					...current.profile,
					ownedSpellItems: result.ownedSpellItems ?? [item.id],
					spellShards: result.spellShards ?? current.profile.spellShards,
				},
			}));
			playPurchaseFx({
				balance: result.spellShards,
				currency: "shards",
				detail: `On your ${slot} weapon`,
				image: spellArt(item.spellId),
				item: item.label,
				price: item.costSpellShards,
				target: "loadout",
			});
			toast.success(`${item.label} added to your ${slot} weapon`);
		} catch (error) {
			failPurchaseFx();
			toast.error(
				error instanceof Error ? error.message : "Could not save this spell"
			);
		}
	}

	return { buySpell, setSpellSlot, spellSlot };
}
