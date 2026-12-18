"use client";

// The Mann Co. tab of the store: the Renown Pass and anything else the
// server lists for money. Checkout leaves the site for the payment page; the
// receipt is the /success page it comes back to, so only a refusal is shown
// here. Nothing on this tab is made from TF2's own art (the money rule,
// purchase/purchase-fx-options.ts).

import { MONEY_CHECKOUT_OPEN, type ShopItem } from "@renown/game-data";
import Image from "next/image";
import { toast } from "sonner";

import { authClient } from "@/lib/auth-client";

import { failPurchaseFx } from "../purchase/purchase-receipt";
import { playSound } from "../sound";
import { Coin, Rule, shopArt } from "./shared";

function OfferArt({ item }: { item: ShopItem }) {
	const art = shopArt(item);
	return art ? (
		<Image alt="" height={120} src={art} unoptimized width={120} />
	) : (
		<Coin glyph="star" />
	);
}

export function StoreOffers({
	authenticated,
	offers,
	pass,
	perks,
}: {
	authenticated: boolean;
	/** What the server lists for money besides the pass. */
	offers: readonly ShopItem[];
	pass: ShopItem | undefined;
	/** What the pass offer lists (passPerks, store-view.tsx). */
	perks: readonly string[];
}) {
	async function purchase(slug: string, button: Element) {
		if (!MONEY_CHECKOUT_OPEN) {
			failPurchaseFx(button);
			toast.error(
				"Mann Co. is not selling for money yet. Nothing was charged."
			);
			return;
		}
		if (!authenticated) {
			failPurchaseFx(button);
			toast.error("Sign in with Steam to buy from Mann Co.");
			return;
		}
		playSound("cart");
		try {
			await authClient.checkout({ slug });
		} catch {
			failPurchaseFx(button);
			toast.error("Mann Co. could not open the checkout. Nothing was charged.");
		}
	}

	return (
		<div className="mc-offers">
			{pass ? (
				<section className="rn-paper st-pass">
					<div>
						<p className="st-pass__label">{pass.name}</p>
						<h2>More contracts, more style</h2>
						<ul className="st-pass__perks pl-sheet__facts">
							{perks.map((perk) => (
								<li key={perk}>{perk}</li>
							))}
						</ul>
						{MONEY_CHECKOUT_OPEN ? (
							<button
								className="rn-btn rn-btn--go"
								data-sound="none"
								onClick={(event) => purchase(pass.slug, event.currentTarget)}
								type="button"
							>
								Get the pass
								<small>{pass.price}</small>
							</button>
						) : (
							<p className="st-pass__label">
								Mann Co. takes no money yet. Nothing here can be bought.
							</p>
						)}
					</div>
					<span className="rn-seal st-pass__seal">
						<span>
							Pass<small>Season</small>
						</span>
					</span>
				</section>
			) : null}

			{offers.length > 0 ? (
				<section aria-label="Mann Co. shelf">
					<Rule>Mann Co. shelf</Rule>
					<div className="st-grid">
						{offers.map((item) => (
							<article className="rn-paper rn-offer" key={item.id}>
								<span className="rn-offer__art">
									<OfferArt item={item} />
								</span>
								<span className="rn-offer__name">
									{item.name}
									<small>{item.badge}</small>
								</span>

								<span className="rn-offer__stub">
									<b>{item.price}</b>
									{MONEY_CHECKOUT_OPEN ? (
										<button
											className="rn-btn rn-btn--go rn-btn--sm"
											data-sound="none"
											onClick={(event) =>
												purchase(item.slug, event.currentTarget)
											}
											type="button"
										>
											Buy
										</button>
									) : null}
								</span>
							</article>
						))}
					</div>
				</section>
			) : null}
		</div>
	);
}
