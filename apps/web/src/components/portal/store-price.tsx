// A price or a balance in the Mann Co. Store, in Australium bars. Every price
// on the store's shelves, in the cart and at checkout is drawn here and
// nowhere else, so the store changes its coin in one place.

import { BarAmount, barsLabel } from "../tf-backpack-art";

/** A price or a balance: the Australium bar and its whole number. */
export function StorePrice({
	bars,
	size = "sm",
}: {
	bars: number;
	size?: "sm" | "lg";
}) {
	return <BarAmount amount={bars} className="mc-price" size={size} />;
}

/** A price in words, for a label or a sentence: "12 Australium bars". */
export function priceWords(bars: number): string {
	return barsLabel(bars);
}
