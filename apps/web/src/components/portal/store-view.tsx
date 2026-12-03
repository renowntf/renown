"use client";

// Store: the Renown Pass, weapon spells bought with earned Spell Shards, and
// the Mann Co. shelf. Everything here is cosmetic.

import type {
	PortalSnapshot,
	ShopItem,
	SpellShopItem,
	WeaponSlot,
} from "@renown/game-data";
import Image from "next/image";
import { toast } from "sonner";

import { authClient } from "@/lib/auth-client";

import { failPurchaseFx, TickingBalance } from "../purchase/purchase-receipt";
import { playSound } from "../sound";
import {
	AuthStrip,
	Coin,
	formatNumber,
	Rule,
	shopArt,
	spellArt,
} from "./shared";

const WEAPON_SLOTS: readonly WeaponSlot[] = ["primary", "secondary", "melee"];

function OfferArt({ item }: { item: ShopItem }) {
	const art = shopArt(item);
	return art ? (
		<Image alt="" height={120} src={art} unoptimized width={120} />
	) : (
		<Coin glyph="star" />
	);
}

export function StoreView({
	authenticated,
	onBuySpell,
	onSpellSlotChange,
	ownedSpellItems,
	snapshot,
	spellShards,
	spellSlot,
}: {
	authenticated: boolean;
	onBuySpell: (item: SpellShopItem, slot: WeaponSlot) => void;
	onSpellSlotChange: (slot: WeaponSlot) => void;
	ownedSpellItems: ReadonlySet<string>;
	snapshot: PortalSnapshot;
	spellShards: number;
	spellSlot: WeaponSlot;
}) {
	// Checkout leaves the site for the payment page; the receipt is the
	// /success page it comes back to. Only a refusal is shown here.
	async function purchase(slug: string, button: Element) {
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
			toast.error("Checkout is not set up on this server yet");
		}
	}
	// Only what the server lists as on sale. The pass and the shelf are not
	// drawn at all while nothing can be bought and delivered.
	const pass = snapshot.shopItems.find((item) => item.kind === "subscription");
	const offers = snapshot.shopItems.filter(
		(item) => item.kind !== "subscription"
	);

	return (
		<div className="rn-view">
			{authenticated ? null : <AuthStrip what="buy from Mann Co." />}

			{pass ? (
				<section className="rn-paper st-pass">
					<div>
						<p className="st-pass__label">{pass.name}</p>
						<h2>More contracts, more style</h2>
						<ul className="pl-sheet__facts st-pass__perks">
							<li>6 extra contract slots</li>
							<li>A new title every month</li>
							<li>Premium cosmetic track</li>
						</ul>
						<button
							className="rn-btn rn-btn--go"
							data-sound="none"
							onClick={(event) => purchase(pass.slug, event.currentTarget)}
							type="button"
						>
							Get the pass
							<small>{pass.price}</small>
						</button>
					</div>
					<span className="rn-seal st-pass__seal">
						<span>
							Pass<small>Season</small>
						</span>
					</span>
				</section>
			) : null}

			<section>
				<Rule
					note={
						authenticated ? (
							<TickingBalance
								currency="shards"
								unit="Spell Shards"
								value={spellShards}
							/>
						) : (
							"Paid with Spell Shards"
						)
					}
				>
					Weapon spells
				</Rule>

				{snapshot.webSpellPurchases ? (
					<div className="st-slots">
						<span>Put the next spell on</span>
						<div className="rn-picks">
							{WEAPON_SLOTS.map((slot) => (
								<button
									className={spellSlot === slot ? "is-on" : ""}
									key={slot}
									onClick={() => onSpellSlotChange(slot)}
									type="button"
								>
									{slot}
								</button>
							))}
						</div>
					</div>
				) : null}
				<div className="st-grid">
					{snapshot.spellShop.map((item) => {
						const owned = ownedSpellItems.has(item.id);
						return (
							<article className="rn-paper rn-offer" key={item.id}>
								<span className="rn-offer__art">
									<Image
										alt=""
										height={120}
										src={spellArt(item.spellId)}
										unoptimized
										width={120}
									/>
								</span>
								<span className="rn-offer__name">
									{item.label}
									<small>
										{item.targetSlot === "any"
											? "Any weapon"
											: `${item.targetSlot} only`}
									</small>
								</span>

								<span className="rn-offer__stub">
									<span>
										<b>{formatNumber(item.costSpellShards)}</b> shards
									</span>
									{snapshot.webSpellPurchases ? (
										<button
											className="rn-btn rn-btn--sm"
											disabled={owned || spellShards < item.costSpellShards}
											onClick={() =>
												onBuySpell(
													item,
													item.targetSlot === "melee" ? "melee" : spellSlot
												)
											}
											type="button"
										>
											{owned ? "Owned" : "Add"}
										</button>
									) : null}
									{!snapshot.webSpellPurchases && owned ? (
										<span>Owned</span>
									) : null}
								</span>
							</article>
						);
					})}
				</div>
			</section>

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
								</span>
							</article>
						))}
					</div>
				</section>
			) : null}
		</div>
	);
}
