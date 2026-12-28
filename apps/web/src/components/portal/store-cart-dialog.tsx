"use client";

// The Mann Co. Store's cart and checkout. The cart lists what you picked
// with its price and your bars; Checkout buys each item in turn with bars
// and ends on the order: what is yours now, and anything Mann Co. could not
// sell (it stays in the cart, and no bars were spent on it).
//
// Money rule: everything in this cart is TF2's own art, so it is paid with
// Australium bars earned in play, never money.

import { type ReactNode, useState } from "react";

import { lockerRefusal, type MeState } from "../cosmetics/me-words";
import { type CosmeticsMe, isCosmeticSlot } from "../cosmetics/types";
import { failPurchaseFx, playPurchaseFx } from "../purchase/purchase-receipt";
import { KIND_ONE } from "./locker-view-items";
import { cartTotal } from "./store-cart";
import { StoreActs, StoreClose, StoreDialog } from "./store-dialog";
import type { StoreGood } from "./store-goods";
import { openLoadout } from "./store-nav";
import { priceWords, StorePrice } from "./store-price";
import { GoodArt } from "./store-tile";

interface Order {
	bought: readonly StoreGood[];
	failed: readonly StoreGood[];
}

/** What a good is, in a word or two: "Hat", "Taunt". */
function typeWords(good: StoreGood): string {
	return good.item ? KIND_ONE[good.item.kind] : "Taunt";
}

function artUrl(good: StoreGood): string | null {
	return good.taunt
		? `/assets/renown/taunt-icons/${good.taunt.id}.webp`
		: (good.item?.image ?? null);
}

/** Why Checkout is off, or null when the order can be placed. */
export function checkoutRefusal({
	authenticated,
	meState,
	purse,
	total,
}: {
	authenticated: boolean;
	meState: MeState;
	purse: number;
	total: number;
}): string | null {
	if (!authenticated) {
		return "Sign in with Steam to check out";
	}
	if (meState === "steam") {
		return "Link Steam to check out";
	}
	if (meState !== "ready") {
		return lockerRefusal(meState);
	}
	return total > purse ? `You need ${priceWords(total - purse)} more` : null;
}

function Rows({
	goods,
	onRemove,
}: {
	goods: readonly StoreGood[];
	onRemove?: (good: StoreGood) => void;
}) {
	return (
		<ul className="mc-cart__rows">
			{goods.map((good) => (
				<li data-type={good.type} key={good.id}>
					<GoodArt good={good} />
					<span className="mc-cart__name">
						<b>{good.name}</b>
						<small>{typeWords(good)}</small>
						{good.item?.limit ? (
							<span className="mc-cart__limit">{good.item.limit}</span>
						) : null}
					</span>
					<StorePrice bars={good.bars} />
					{onRemove ? (
						<button
							aria-label={`Remove ${good.name}`}
							className="mc-cart__remove"
							data-sound="item-drop"
							onClick={() => onRemove(good)}
							title="Remove"
							type="button"
						>
							<svg aria-hidden="true" viewBox="0 0 12 12">
								<path d="m2.5 2.5 7 7m0-7-7 7" />
							</svg>
						</button>
					) : null}
				</li>
			))}
		</ul>
	);
}

/** The order's buttons: back to the shelves, and to the Loadout when
 * something bought can be worn. */
function OrderActs({ order }: { order: Order }) {
	const worn = order.bought.find(
		(good) => good.taunt || (good.item && isCosmeticSlot(good.item.kind))
	);
	return (
		<div className="mc-cart__acts">
			<StoreClose className="mc-btn">Keep shopping</StoreClose>
			{worn ? (
				<button
					className="mc-btn mc-btn--go"
					onClick={() =>
						worn.item && isCosmeticSlot(worn.item.kind)
							? openLoadout(worn.item.kind, worn.item.id)
							: openLoadout("taunts")
					}
					type="button"
				>
					Open your Loadout
				</button>
			) : null}
		</div>
	);
}

/** The order once checkout is done: what is yours now, and what Mann Co.
 * could not sell. */
function OrderSheet({ acts, order }: { acts: ReactNode; order: Order }) {
	return (
		<div className="mc-cart" data-testid="store-order">
			<h2>{order.bought.length > 0 ? "Order complete" : "Order not placed"}</h2>
			{order.bought.length > 0 ? (
				<>
					<p className="mc-cart__line">
						{order.bought.length === 1
							? "It is yours now. Wear it from your Loadout."
							: "They are yours now. Wear them from your Loadout."}
					</p>
					<Rows goods={order.bought} />
				</>
			) : null}
			{order.failed.length > 0 ? (
				<>
					<p className="mc-cart__line mc-cart__line--bad" role="alert">
						{order.failed.length === 1
							? "Mann Co. could not complete this order. No bars were spent on it, and it is still in your cart."
							: "Mann Co. could not complete these orders. No bars were spent on them, and they are still in your cart."}
					</p>
					<Rows goods={order.failed} />
				</>
			) : null}
			<StoreActs>{acts}</StoreActs>
		</div>
	);
}

export function StoreCartDialog({
	authenticated,
	buy,
	goods,
	me,
	meState,
	onClose,
	onRemove,
	onShop,
}: {
	authenticated: boolean;
	buy: (itemId: string) => Promise<boolean>;
	/** What the cart holds and can still buy. */
	goods: readonly StoreGood[];
	me: CosmeticsMe | null;
	meState: MeState;
	onClose: () => void;
	onRemove: (good: StoreGood) => void;
	/** Closes the cart on the item shelves. */
	onShop: () => void;
}) {
	const [paying, setPaying] = useState(false);
	const [order, setOrder] = useState<Order | null>(null);

	const total = cartTotal(goods);
	const purse = me?.bars ?? 0;
	const refusal = checkoutRefusal({ authenticated, meState, purse, total });

	async function checkout(button: HTMLButtonElement) {
		if (!me || paying || refusal !== null || goods.length === 0) {
			return;
		}
		setPaying(true);
		const picked = [...goods];
		const bought: StoreGood[] = [];
		const failed: StoreGood[] = [];
		// One at a time: each buy is checked against the bars left.
		for (const good of picked) {
			if (await buy(good.id)) {
				bought.push(good);
			} else {
				failed.push(good);
			}
		}
		setPaying(false);
		setOrder({ bought, failed });
		for (const good of bought) {
			onRemove(good);
		}
		const [first] = bought;
		if (!first) {
			failPurchaseFx(button);
			return;
		}
		const spent = cartTotal(bought);
		playPurchaseFx({
			balance: Math.max(0, purse - spent),
			currency: "bars",
			detail: bought.length === 1 ? typeWords(first) : "Your Mann Co. order",
			from: button,
			image: artUrl(first),
			item: bought.length === 1 ? first.name : `${bought.length} items`,
			price: spent,
			target: "loadout",
		});
	}

	if (order) {
		const acts = <OrderActs order={order} />;
		return (
			<StoreDialog acts={acts} label="Your order" onClose={onClose}>
				<OrderSheet acts={acts} order={order} />
			</StoreDialog>
		);
	}

	const cartActs =
		goods.length === 0 ? (
			<div className="mc-cart__acts">
				<button className="mc-btn mc-btn--go" onClick={onShop} type="button">
					Start shopping
				</button>
			</div>
		) : (
			<div className="mc-cart__acts">
				<StoreClose className="mc-btn">Keep shopping</StoreClose>
				<button
					aria-describedby={refusal ? "mc-cart-why" : undefined}
					className="mc-btn mc-btn--go"
					data-sound="none"
					data-testid="store-checkout"
					disabled={paying || refusal !== null}
					onClick={(event) => checkout(event.currentTarget)}
					type="button"
				>
					{paying ? "Paying" : "Pay in bars"}
				</button>
			</div>
		);
	return (
		<StoreDialog acts={cartActs} label="Your cart" onClose={onClose}>
			<div className="mc-cart" data-testid="store-cart">
				<h2>Your cart</h2>
				{goods.length === 0 ? (
					<>
						<p className="mc-cart__line">
							Nothing in it yet. Pick something off the shelves.
						</p>
						<StoreActs>{cartActs}</StoreActs>
					</>
				) : (
					<>
						<Rows goods={goods} onRemove={paying ? undefined : onRemove} />
						<dl className="mc-cart__sums">
							<div>
								<dt>Total</dt>
								<dd>
									<StorePrice bars={total} />
								</dd>
							</div>
							{me ? (
								<>
									<div>
										<dt>Your bars</dt>
										<dd>
											<StorePrice bars={purse} />
										</dd>
									</div>
									{total <= purse ? (
										<div>
											<dt>Left after this order</dt>
											<dd>
												<StorePrice bars={purse - total} />
											</dd>
										</div>
									) : null}
								</>
							) : null}
						</dl>
						{refusal ? (
							<p className="mc-cart__line mc-cart__line--bad" id="mc-cart-why">
								{refusal}
							</p>
						) : null}
						<StoreActs>{cartActs}</StoreActs>
					</>
				)}
			</div>
		</StoreDialog>
	);
}
