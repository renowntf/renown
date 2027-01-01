"use client";

// The Mann Co. Store's cart and checkout. The cart lists what you picked
// with its price and your bars; Checkout buys each item in turn with bars
// and ends on the order: what is yours now, anything Mann Co. could not sell
// (it stays in the cart, and no bars were spent on it), and anything whose
// answer got lost. A merc who closes the cart while it pays reads the bad
// news in a toast (store-order.ts).
//
// Money rule: everything in this cart is TF2's own art, so it is paid with
// Australium bars earned in play, never money.

import {
	Fragment,
	type ReactNode,
	useEffect,
	useRef,
	useState,
	useSyncExternalStore,
} from "react";
import { toast } from "sonner";

import {
	lockerRefusal,
	type MeState,
	refusedWords,
} from "../cosmetics/me-words";
import { type BuyAnswer, walletSession } from "../cosmetics/my-cosmetics";
import type { CosmeticsMe } from "../cosmetics/types";
import { failPurchaseFx, playPurchaseFx } from "../purchase/purchase-receipt";
import { goConnectSteam, goSignInWithSteam } from "../steam-sign-in-button";
import { KIND_ONE } from "./locker-view-items";
import { cartTotal } from "./store-cart";
import { StoreActs, StoreClose, StoreDialog } from "./store-dialog";
import type { StoreGood } from "./store-goods";
import { openLoadout } from "./store-nav";
import {
	byReason,
	type Order,
	payingOrder,
	placeOrder,
	reportOrder,
} from "./store-order";
import { priceWords, StorePrice } from "./store-price";
import { GoodArt } from "./store-tile";

/** What an order's good can come to, in the order the sheet lists them. */
type OrderPart = "bought" | "had" | "refused" | "unsure";

/** The line over each part of an order: for one good, and for more. A good
 * can be a hat, a taunt or a lobby, so the words fit them all. */
const ORDER_LINES: Readonly<Record<OrderPart, readonly [string, string]>> = {
	bought: [
		"It is yours now. Find it in your Loadout.",
		"They are yours now. Find them in your Loadout.",
	],
	had: [
		"You had this already. No bars were spent on it.",
		"You had these already. No bars were spent on them.",
	],
	refused: [
		"No bars were spent on it, and it is still in your cart.",
		"No bars were spent on them, and they are still in your cart.",
	],
	unsure: [
		"Mann Co.'s answer got lost. It is still in your cart, and trying again never charges you twice.",
		"Mann Co.'s answers got lost. They are still in your cart, and trying again never charges you twice.",
	],
};

/** The line over goods of one part; a refusal starts with its reason. */
function orderLine(
	part: OrderPart,
	goods: readonly StoreGood[],
	reason: string | null
): string {
	const one = goods.length === 1;
	const line = ORDER_LINES[part][one ? 0 : 1];
	return part === "refused"
		? `${refusedWords(one ? "this order" : "these orders", reason)} ${line}`
		: line;
}

function orderTitle(order: Order): string {
	if (order.bought.length > 0) {
		return "Order complete";
	}
	return order.unsure.length > 0 ? "Order not confirmed" : "Order not placed";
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

/** The buttons of a cart with nothing on show: open it again, wait for it, or
 * fill it. */
export function EmptyCartActs({
	hold,
	onRetry,
	onShop,
}: {
	hold: string | null;
	onRetry: (() => void) | null;
	onShop: () => void;
}) {
	if (onRetry) {
		return (
			<div className="mc-cart__acts">
				<button className="mc-btn mc-btn--go" onClick={onRetry} type="button">
					Try again
				</button>
			</div>
		);
	}
	return (
		<div className="mc-cart__acts">
			{hold ? (
				<StoreClose className="mc-btn">Keep shopping</StoreClose>
			) : (
				<button className="mc-btn mc-btn--go" onClick={onShop} type="button">
					Start shopping
				</button>
			)}
		</div>
	);
}

/** The way out of a checkout that waits for Steam, in the place of the pay
 * button: sign in, or connect Steam to the account. Null when Steam is not
 * what is missing. */
export function cartSteamStep(
	authenticated: boolean,
	meState: MeState
): { go: () => void; label: string } | null {
	if (!authenticated) {
		return { go: () => goSignInWithSteam(), label: "Sign in with Steam" };
	}
	return meState === "steam"
		? { go: () => void goConnectSteam(), label: "Connect Steam" }
		: null;
}

/** The order's buttons: back to the shelves, and to the Loadout when
 * something bought can be worn. */
function OrderActs({ order }: { order: Order }) {
	const worn = order.bought.find((good) => good.taunt || good.item);
	return (
		<div className="mc-cart__acts">
			<StoreClose className="mc-btn">Keep shopping</StoreClose>
			{worn ? (
				<button
					className="mc-btn mc-btn--go"
					onClick={() =>
						worn.item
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

/** The order once checkout is done, part by part. A refused good that is no
 * longer in the cart (`left`) is one the merc turned out to have. */
export function OrderSheet({
	acts,
	left,
	order,
}: {
	acts: ReactNode;
	left: readonly StoreGood[];
	order: Order;
}) {
	const inCart = new Set(left.map((good) => good.id));
	const refused = order.refused.filter((good) => inCart.has(good.id));
	const parts: [OrderPart, readonly StoreGood[], string | null][] = [
		["bought", order.bought, null],
		["had", order.refused.filter((good) => !inCart.has(good.id)), null],
		...byReason(refused, order.reasons).map(
			([reason, goods]): [OrderPart, readonly StoreGood[], string | null] => [
				"refused",
				goods,
				reason,
			]
		),
		["unsure", order.unsure, null],
	];
	return (
		<div className="mc-cart" data-testid="store-order">
			<h2>{orderTitle(order)}</h2>
			{parts.map(([part, goods, reason]) =>
				goods.length > 0 ? (
					<Fragment key={`${part} ${reason ?? ""}`}>
						{part === "bought" ? (
							<p className="mc-cart__line">{orderLine(part, goods, reason)}</p>
						) : (
							<p className="mc-cart__line mc-cart__line--bad" role="alert">
								{orderLine(part, goods, reason)}
							</p>
						)}
						<Rows goods={goods} />
					</Fragment>
				) : null
			)}
			<StoreActs>{acts}</StoreActs>
		</div>
	);
}

export function StoreCartDialog({
	authenticated,
	buy,
	goods: inCart,
	hold,
	me,
	meState,
	onClose,
	onRemove,
	onRetry,
	onShop,
	still,
}: {
	authenticated: boolean;
	buy: (itemId: string) => Promise<BuyAnswer>;
	/** What the cart holds and can still buy. */
	goods: readonly StoreGood[];
	/** Why the cart is held back, or null when it is open. */
	hold: string | null;
	me: CosmeticsMe | null;
	meState: MeState;
	onClose: () => void;
	onRemove: (good: StoreGood) => void;
	/** Opens the cart again after it did not open; null when that is no help. */
	onRetry: (() => void) | null;
	/** Closes the cart on the item shelves. */
	onShop: () => void;
	/** Whether the cart still holds a good, asked before each buy. */
	still: (good: StoreGood) => boolean;
}) {
	// What is being paid, as it stood when Checkout was pressed: each buy takes
	// its good out of the cart and its price off the purse at once, and the
	// list on screen stays as it was until the order is done. Never the order
	// of a merc who has signed out since.
	const underway = useSyncExternalStore(
		payingOrder.subscribe,
		payingOrder.get,
		payingOrder.get
	);
	const paying = underway?.session === walletSession() ? underway : null;
	const [order, setOrder] = useState<Order | null>(null);
	// True once the merc has left this sheet. An order on its way goes on.
	const away = useRef(false);
	useEffect(() => {
		away.current = false;
		return () => {
			away.current = true;
		};
	}, []);

	const goods = paying?.goods ?? inCart;
	const total = cartTotal(goods);
	const purse = paying?.purse ?? me?.bars ?? 0;
	const refusal = paying
		? null
		: checkoutRefusal({ authenticated, meState, purse, total });

	async function checkout(button: HTMLButtonElement) {
		if (!me || paying || refusal !== null || goods.length === 0) {
			return;
		}
		const picked = [...goods];
		const mine = { goods: picked, purse, session: walletSession() };
		payingOrder.set(mine);
		const done = await placeOrder(picked, buy, walletSession, still);
		// The next merc may have an order of their own on its way by now.
		if (payingOrder.get() === mine) {
			payingOrder.set(null);
		}
		if (!done) {
			return;
		}
		const { bought } = done;
		reportOrder(done, {
			away: away.current,
			show: setOrder,
			tell: (news) => toast.error(news, { duration: 10_000 }),
		});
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
				<OrderSheet acts={acts} left={inCart} order={order} />
			</StoreDialog>
		);
	}

	const steam = paying ? null : cartSteamStep(authenticated, meState);
	const cartActs =
		goods.length === 0 ? (
			<EmptyCartActs hold={hold} onRetry={onRetry} onShop={onShop} />
		) : (
			<div className="mc-cart__acts">
				<StoreClose className="mc-btn">Keep shopping</StoreClose>
				{steam ? (
					<button
						className="mc-btn mc-btn--go"
						data-testid="store-steam"
						onClick={steam.go}
						type="button"
					>
						{steam.label}
					</button>
				) : (
					<button
						aria-describedby={refusal ? "mc-cart-why" : undefined}
						className="mc-btn mc-btn--go"
						data-sound="none"
						data-testid="store-checkout"
						disabled={paying !== null || refusal !== null}
						onClick={(event) => checkout(event.currentTarget)}
						type="button"
					>
						{paying ? "Paying" : "Pay in bars"}
					</button>
				)}
			</div>
		);
	return (
		<StoreDialog
			acts={cartActs}
			label="Your cart"
			onClose={onClose}
			onLeaving={() => {
				away.current = true;
			}}
		>
			<div className="mc-cart" data-testid="store-cart">
				<h2>Your cart</h2>
				{goods.length === 0 ? (
					<>
						<p className="mc-cart__line" role="status">
							{hold ?? "Nothing in it yet. Pick something off the shelves."}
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
