"use client";

// The lobby's taunt shop: a panel over the left side, your merc beside it.
// The Store's "Try it on" opens the lobby at /?taunts, with the panel up. It
// opens only while the Catalog lists a taunt (taunt-offers.ts).

import { useCallback, useEffect, useState } from "react";

import { useTauntSources } from "../cosmetics/catalog-store";
import { catalogHasTaunts } from "./taunt-offers";

export interface TauntShopState {
	close: () => void;
	/** Opens the shop; undefined while the Catalog lists no taunt. */
	openShop: (() => void) | undefined;
	shown: boolean;
}

export function useTauntShop(): TauntShopState {
	const [open, setOpen] = useState(false);
	const hasTaunts = catalogHasTaunts(useTauntSources());
	useEffect(() => {
		if (new URLSearchParams(window.location.search).has("taunts")) {
			window.history.replaceState(window.history.state, "", "/");
			setOpen(true);
		}
	}, []);
	const close = useCallback(() => setOpen(false), []);
	const show = useCallback(() => setOpen(true), []);
	return {
		close,
		openShop: hasTaunts ? show : undefined,
		shown: open && hasTaunts,
	};
}
