"use client";

// The cart as the Mann Co. Store shows it: whose it is, the goods in it that
// can still be bought, and in words why nothing can go in.

import { useMemo } from "react";

import { useSession } from "@/lib/use-session";

import type { MeState } from "../cosmetics/me-words";
import { reloadMyCosmetics } from "../cosmetics/my-cosmetics";
import {
	cartGoods,
	cartHold,
	cartOwner,
	cartRefusal,
	stillInCart,
	useStoreCart,
} from "./store-cart";
import type { StoreGood } from "./store-goods";

export function useMyCart({
	authenticated,
	goods,
	meState,
	owned,
	steamId,
}: {
	authenticated: boolean;
	goods: readonly StoreGood[];
	meState: MeState;
	owned: ReadonlySet<string>;
	/** The merc's Steam ID, null while nothing has told it. */
	steamId: string | null;
}): {
	add: (good: StoreGood) => void;
	goods: StoreGood[];
	/** Why the cart is held back, or null when it is open. */
	hold: string | null;
	ids: string[];
	/** Opens it again after it did not open; null while that is no help. */
	onRetry: (() => void) | null;
	/** Why nothing more can go in, or null. */
	refusal: string | null;
	remove: (good: StoreGood) => void;
	/** Whether the cart holds it at this moment, also long after a render. */
	still: (good: StoreGood) => boolean;
} {
	const { isPending } = useSession();
	const owner = cartOwner({
		authenticated,
		meState,
		pending: isPending,
		steamId,
	});
	const { add, ids, remove } = useStoreCart(owner);
	const inCart = useMemo(
		() => cartGoods(ids, goods, owned),
		[goods, ids, owned]
	);
	const shownIds = useMemo(() => inCart.map((good) => good.id), [inCart]);
	const opening = !authenticated || meState === "loading";
	const hold = cartHold(owner, opening);
	return {
		add: (good) => add(good.id, shownIds),
		goods: inCart,
		hold,
		ids: shownIds,
		onRetry: hold && !opening ? reloadMyCosmetics : null,
		refusal: cartRefusal(hold, inCart.length),
		remove: (good) => remove(good.id),
		still: (good) => stillInCart(owner, good.id),
	};
}
