"use client";

// What every buy on the site does once the server has said yes: a Mann Co.
// till slip feeds out of the button that was pressed and tears off, a rubber
// stamp slams PAID on it, the item icon arcs into the backpack (or the
// loadout), and the balance counts down. A refused buy shakes the button.
//
// Call it from anywhere, after the server confirms:
//
//   playPurchaseFx({ item: "Fireball imprint", image, price: 8,
//     currency: "bars", balance: 40, target: "loadout" });
//
// or, inside a component, `const fx = usePurchaseFx(); fx.play({ ... })`.
// Nothing needs mounting: the first call puts one layer on the page and
// every later call reuses it. A new buy replaces the slip still showing.
//
// Money rule: nothing made from Valve's TF2 art is sold for real money. Those
// things are paid with earned Australium bars (or credits), so a receipt
// never shows dollars, and this component has no way to.
//
// The slip is receipt-slip.tsx, the balances ticking-balance.tsx; the look
// and the motion are styles/purchase.css, and TIMES (purchase-fx-options.ts)
// match it.

import { createRoot, type Root } from "react-dom/client";

import { prefersReducedMotion } from "@/lib/reduced-motion";
import { zoneDay } from "@/lib/time-zone/format";
import { currentTimeZone } from "@/lib/time-zone/store";

import { playSound, type SoundId } from "../sound";
import {
	CALM_TIMES,
	type PurchaseFxOptions,
	sfx,
	TIMES,
} from "./purchase-fx-options";
import { isOnScreen, pressedElement } from "./purchase-page";
import { PurchaseReceipt } from "./receipt-slip";
import { setLandingAt } from "./ticking-balance";

export {
	formatAmount,
	type PurchaseCurrency,
	type PurchaseFxOptions,
} from "./purchase-fx-options";
export { TickingBalance } from "./ticking-balance";

// ---------- The one layer, and the calls ----------

let root: Root | null = null;
let shownKey = 0;

function layer(): Root {
	if (!root) {
		const element = document.createElement("div");
		element.setAttribute("data-purchase-fx", "");
		document.body.append(element);
		root = createRoot(element);
	}
	return root;
}

/** Plays the receipt for a buy the server has confirmed. Safe to call from
 * anywhere; does nothing on the server. */
export function playPurchaseFx(fx: PurchaseFxOptions) {
	if (typeof window === "undefined") {
		return;
	}
	const calm = prefersReducedMotion();
	const times = calm ? CALM_TIMES : TIMES;
	const pressed = pressedElement(fx.from);
	const rect = pressed?.getBoundingClientRect() ?? null;
	const anchor = pressed && rect && isOnScreen(pressed) ? rect : null;
	const width = Math.min(248, document.documentElement.clientWidth - 24);
	const now = new Date();
	const order = {
		date: zoneDay(now, currentTimeZone()),
		number: String(now.getTime() % 100_000).padStart(5, "0"),
	};
	setLandingAt(performance.now() + times.fly + times.flight);
	shownKey += 1;
	const key = shownKey;
	sfx("purchase", "cart");
	layer().render(
		<PurchaseReceipt
			anchor={anchor}
			calm={calm}
			fx={fx}
			key={key}
			onDone={() => {
				if (shownKey === key) {
					layer().render(null);
				}
			}}
			order={order}
			pressed={pressed}
			width={width}
		/>
	);
}

/** A refused buy: the error sound, and the button shakes its head. */
export function failPurchaseFx(
	from?: Element | null,
	sound: SoundId = "error"
) {
	if (typeof window === "undefined") {
		return;
	}
	playSound(sound);
	const element = pressedElement(from);
	if (!element || prefersReducedMotion()) {
		return;
	}
	element.animate(
		[
			{ transform: "translateX(0)" },
			{ transform: "translateX(-7px)" },
			{ transform: "translateX(6px)" },
			{ transform: "translateX(-4px)" },
			{ transform: "translateX(3px)" },
			{ transform: "translateX(-1px)" },
			{ transform: "translateX(0)" },
		],
		{ duration: 380, easing: "ease-out" }
	);
}

const PURCHASE_FX = { fail: failPurchaseFx, play: playPurchaseFx } as const;

/** The same two calls, for components that prefer a hook. */
export function usePurchaseFx() {
	return PURCHASE_FX;
}
