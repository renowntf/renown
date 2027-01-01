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

import { notBoughtWords } from "../cosmetics/me-words";
import {
	reloadMyCosmetics,
	setMyBars,
	useMyCosmetics,
	walletSession,
} from "../cosmetics/my-cosmetics";
import { pressedElement } from "../purchase/purchase-page";
import { playSound } from "../sound";
import { spellArt } from "./shared";

interface SpellShopOptions {
	/** Plays the refusal and returns true when there is no connection. */
	offlineRefusal: () => boolean;
	/** Reads the merc's record again: a purchase did not end as sold, and the
	 * API may have the spell all the same. */
	onUnsure: () => void;
	ownedSpellItems: ReadonlySet<string>;
	setOwnedSpellItems: Dispatch<SetStateAction<Set<string>>>;
	setSnapshot: Dispatch<SetStateAction<PortalSnapshot>>;
	/** Signed in and online: the wallet can be read. */
	walletOpen: boolean;
}

/** The receipt is its own chunk: every page mounts this hook, few buy. */
const loadReceipt = () => import("../purchase/purchase-receipt");

type PurchaseAnswer = {
	bars?: number;
	error?: string;
	ownedSpellItems?: string[];
} | null;

/** What a purchase that did not go through says: the API's own words, or that
 * its answer got lost. `status` is null when none came. */
export function spellProblem(status: number | null, said?: string): string {
	if (said) {
		return said;
	}
	return status !== null && status >= 400 && status < 500
		? "Sign in with Steam to keep this spell"
		: notBoughtWords("unsure");
}

export function useSpellShop({
	offlineRefusal,
	onUnsure,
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
		// Fetched while the server answers. Without it the buy still counts and
		// the toast still says so.
		const from = pressedElement(null);
		const receipt = loadReceipt().catch(() => null);
		const session = walletSession();
		const refuse = (problem: string) => {
			reloadMyCosmetics();
			onUnsure();
			void receipt.then((fx) => fx?.failPurchaseFx(from));
			toast.error(problem);
		};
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
			if (session !== walletSession()) {
				// The buyer signed out: the bars and the spell are not for the
				// page of the next merc.
				return;
			}
			if (!response.ok || typeof result?.bars !== "number") {
				refuse(spellProblem(response.status, result?.error));
				return;
			}
			const owned = result.ownedSpellItems ?? [item.id];
			setMyBars(result.bars);
			setOwnedSpellItems(new Set(owned));
			setSnapshot((current) => ({
				...current,
				profile: { ...current.profile, ownedSpellItems: owned },
			}));
			const balance = result.bars;
			void receipt.then((fx) =>
				fx?.playPurchaseFx({
					balance,
					currency: "bars",
					detail: "Put it on a weapon in game",
					from,
					image: spellArt(item.spellId),
					item: item.label,
					price: item.costBars,
					target: "loadout",
				})
			);
			toast.success(`${item.label} is yours. Put it on a weapon in game.`);
		} catch {
			if (session === walletSession()) {
				refuse(spellProblem(null));
			}
		}
	}

	return { buySpell };
}
