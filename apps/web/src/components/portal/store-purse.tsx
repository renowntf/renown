"use client";

// The purse and the cart button at the top of the Mann Co. Store.

import Image from "next/image";

import { type MeState, purseWords } from "../cosmetics/me-words";
import { StorePrice } from "./store-price";

function cartLabel(count: number, held: boolean): string {
	if (held) {
		return "Your cart, not open yet";
	}
	return count === 1 ? "Your cart, 1 item" : `Your cart, ${count} items`;
}

export function StorePurse({
	authenticated,
	bars,
	count,
	held,
	meState,
	onCart,
}: {
	authenticated: boolean;
	/** Null while the wallet is not known. */
	bars: number | null;
	/** The items in the cart. */
	count: number;
	/** Nobody can say yet whose cart to show. */
	held: boolean;
	meState: MeState;
	onCart: () => void;
}) {
	return (
		<div className="mc-purse">
			<dl className="mc-wallet">
				<div>
					<dt>Your bars</dt>
					<dd>
						{bars === null ? (
							<span className="mc-wallet__none">
								{purseWords(authenticated, meState)}
							</span>
						) : (
							<StorePrice bars={bars} size="lg" />
						)}
					</dd>
				</div>
			</dl>
			<button
				aria-label={cartLabel(count, held)}
				className="mc-cartbtn"
				data-sound="panel-open"
				data-testid="store-cart-button"
				onClick={onCart}
				type="button"
			>
				<Image
					alt=""
					height={122}
					src="/assets/tf2/store/cart.webp"
					unoptimized
					width={128}
				/>
				<b>({held ? "…" : count})</b>
			</button>
		</div>
	);
}
