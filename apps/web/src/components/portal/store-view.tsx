"use client";

// Store: buying only. One row of shelves (shelves.ts), the same row and order
// as the Loadout, where what you buy is worn:
//   cosmetic shelves   the Mann Co. Catalog for metal (the Loadout's board in
//                      "shop" mode)
//   Taunts             TF2's taunts, for metal (store-taunts.tsx)
//   Spells             weapon spells, for Spell Shards earned in play
//   Mann Co.           the Renown Pass and the money shelf, only while the
//                      server lists something on sale
// A shelf shows only while it has something for sale. Every item says its
// own price; the wallet sits above the row. Everything here is cosmetic.

import type {
	PortalSnapshot,
	ShopItem,
	SpellShopItem,
	WeaponSlot,
} from "@renown/game-data";
import Image from "next/image";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";

import { authClient } from "@/lib/auth-client";

import { useTauntSources } from "../cosmetics/catalog-store";
import { useMyCosmetics } from "../cosmetics/my-cosmetics";
import { useCosmeticCatalog } from "../cosmetics/use-cosmetics";
import { tauntOffers } from "../lobby/taunt-offers";
import { failPurchaseFx, TickingBalance } from "../purchase/purchase-receipt";
import { playSound } from "../sound";
import { LockerView } from "./locker-view";
import { MetalBars } from "./locker-view-metal";
import { forSale, type LockerYou } from "./locker-view-state";
import {
	AuthStrip,
	Coin,
	formatNumber,
	Rule,
	shopArt,
	spellArt,
} from "./shared";
import { ShelfLayout, type ShelfTab, ShelfTabs } from "./shelf-tabs";
import { isKindShelf, SHELVES, shelfOfHash } from "./shelves";
import { PORTAL_GO_EVENT, type StoreShelf } from "./store-nav";
import { StoreTaunts } from "./store-taunts";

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
	ownedSpellItems,
	snapshot,
	spellShards,
	you,
}: {
	authenticated: boolean;
	onBuySpell: (item: SpellShopItem, slot: WeaponSlot) => void;
	ownedSpellItems: ReadonlySet<string>;
	snapshot: PortalSnapshot;
	spellShards: number;
	you?: LockerYou;
}) {
	// Only what the server lists as on sale. The pass and the shelf are not
	// drawn at all while nothing can be bought and delivered.
	const pass = snapshot.shopItems.find((item) => item.kind === "subscription");
	const offers = snapshot.shopItems.filter(
		(item) => item.kind !== "subscription"
	);

	const { answer: mine } = useMyCosmetics(authenticated);
	const me = mine.status === "ready" ? mine.data : null;

	// How many of each kind Mann Co. sells for metal. Until the catalog
	// answers, every shelf that is ever sold stands.
	const catalogAnswer = useCosmeticCatalog();
	const forSaleCounts = useMemo(() => {
		if (catalogAnswer.status !== "ready") {
			return null;
		}
		const counts = new Map<string, number>();
		for (const item of catalogAnswer.data) {
			if (forSale(item)) {
				counts.set(item.kind, (counts.get(item.kind) ?? 0) + 1);
			}
		}
		return counts;
	}, [catalogAnswer]);

	// Taunts count like every other shelf: the taunts Mann Co. sells for
	// metal. With none for sale the shelf stands down (the Store's rule).
	const tauntSources = useTauntSources();
	const tauntsForSale = useMemo(
		() =>
			catalogAnswer.status === "ready"
				? tauntOffers([], tauntSources).filter(
						(offer) => offer.state === "sale" && offer.taunt.itemId
					).length
				: null,
		[catalogAnswer.status, tauntSources]
	);

	const tabs = useMemo(() => {
		const list: ShelfTab<StoreShelf>[] = [];
		for (const shelf of SHELVES) {
			if (!shelf.sold) {
				continue;
			}
			if (isKindShelf(shelf.id)) {
				const count = forSaleCounts?.get(shelf.id);
				if (forSaleCounts && !count) {
					continue;
				}
				list.push({ ...shelf, count });
			} else if (shelf.id === "spells") {
				// Spells are a shelf only while the web can sell them; with web
				// buying off, the game server keeps the ledger.
				if (snapshot.webSpellPurchases && snapshot.spellShop.length > 0) {
					list.push({ ...shelf, count: snapshot.spellShop.length });
				}
			} else if (shelf.id === "taunts") {
				if (tauntsForSale === 0) {
					continue;
				}
				list.push({ ...shelf, count: tauntsForSale ?? undefined });
			} else {
				list.push(shelf);
			}
		}
		if (pass || offers.length > 0) {
			list.push({ group: "lead", id: "mann-co", label: "Mann Co." });
		}
		return list;
	}, [
		forSaleCounts,
		offers.length,
		pass,
		snapshot.spellShop.length,
		snapshot.webSpellPurchases,
		tauntsForSale,
	]);

	// The open shelf lives in the address's hash, so a link from the
	// Loadout or the lobby opens the right one.
	const [shelf, setShelf] = useState<StoreShelf | null>(null);
	useEffect(() => {
		function read() {
			const { hash } = window.location;
			if (hash === "#mann-co") {
				setShelf("mann-co");
				return;
			}
			const place = shelfOfHash(hash);
			// The old #cosmetics address opens the first cosmetic shelf.
			setShelf(place === "cosmetics" ? "hat" : place);
		}
		read();
		// The portal moves the address first; read it once it has.
		function soon() {
			window.setTimeout(read, 0);
		}
		window.addEventListener("popstate", read);
		window.addEventListener(PORTAL_GO_EVENT, soon);
		return () => {
			window.removeEventListener("popstate", read);
			window.removeEventListener(PORTAL_GO_EVENT, soon);
		};
	}, []);
	const open: StoreShelf =
		(shelf && tabs.find((tab) => tab.id === shelf)?.id) ??
		tabs[0]?.id ??
		"taunts";
	const openKind = open !== "mann-co" && isKindShelf(open) ? open : null;

	function pick(next: StoreShelf) {
		setShelf(next);
		const { pathname, search } = window.location;
		window.history.replaceState(
			window.history.state,
			"",
			`${pathname}${search}#${next}`
		);
	}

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
			toast.error("Mann Co. could not open the checkout. Nothing was charged.");
		}
	}

	return (
		<div className="rn-view st">
			{authenticated ? null : <AuthStrip what="buy from Mann Co." />}

			<div className="st-folder">
				<header className="st-head">
					<dl className="st-purse">
						<div>
							<dt>Your metal</dt>
							<dd>
								{me ? (
									<MetalBars all scrap={me.metalScrap} />
								) : (
									<span className="st-purse__none">
										{authenticated ? "Counting" : "Sign in"}
									</span>
								)}
							</dd>
						</div>
						<div>
							<dt>Spell Shards</dt>
							<dd>
								{authenticated ? (
									<TickingBalance
										currency="shards"
										unit="shards"
										value={spellShards}
									/>
								) : (
									<span className="st-purse__none">Sign in</span>
								)}
							</dd>
						</div>
					</dl>
				</header>

				<ShelfLayout
					shelves={
						<ShelfTabs label="Store" onPick={pick} tabs={tabs} value={open} />
					}
				>
					<section
						aria-label={tabs.find((tab) => tab.id === open)?.label ?? "Store"}
						className="st-panel"
						data-section={open}
						id="st-panel"
						role="tabpanel"
					>
						{open === "taunts" ? (
							<StoreTaunts authenticated={authenticated} />
						) : null}

						{openKind ? (
							<LockerView
								authenticated={authenticated}
								key={openKind}
								kind={openKind}
								mode="shop"
								you={you}
							/>
						) : null}

						{open === "spells" ? (
							<SpellShelf
								onBuySpell={onBuySpell}
								ownedSpellItems={ownedSpellItems}
								snapshot={snapshot}
								spellShards={spellShards}
							/>
						) : null}

						{open === "mann-co" ? (
							<>
								{pass ? (
									<section className="rn-paper st-pass">
										<div>
											<p className="st-pass__label">{pass.name}</p>
											<h2>More contracts, more style</h2>
											<ul className="st-pass__perks pl-sheet__facts">
												<li>6 extra contract slots</li>
												<li>A new title every month</li>
												<li>Premium cosmetic track</li>
											</ul>
											<button
												className="rn-btn rn-btn--go"
												data-sound="none"
												onClick={(event) =>
													purchase(pass.slug, event.currentTarget)
												}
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
							</>
						) : null}
					</section>
				</ShelfLayout>
			</div>
		</div>
	);
}

/** The spells, each with its price in Spell Shards. A spell is cast on one
 * weapon when it is bought, so Buy asks which (a melee-only spell goes on
 * the melee weapon). */
function SpellShelf({
	onBuySpell,
	ownedSpellItems,
	snapshot,
	spellShards,
}: {
	onBuySpell: (item: SpellShopItem, slot: WeaponSlot) => void;
	ownedSpellItems: ReadonlySet<string>;
	snapshot: PortalSnapshot;
	spellShards: number;
}) {
	const [choosing, setChoosing] = useState<string | null>(null);
	return (
		<>
			<p className="st-blurb">
				Halloween spells for your weapons, paid with Spell Shards that drop in
				play. A spell stays on the weapon you buy it for.
			</p>
			<div className="st-grid">
				{snapshot.spellShop.map((item) => {
					const owned = ownedSpellItems.has(item.id);
					const short = spellShards < item.costSpellShards;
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
								{owned ? (
									<span>Owned</span>
								) : choosing === item.id && item.targetSlot !== "melee" ? (
									<span className="st-spell-slots">
										{WEAPON_SLOTS.map((slot) => (
											<button
												className="rn-btn rn-btn--go rn-btn--sm"
												key={slot}
												onClick={() => {
													setChoosing(null);
													onBuySpell(item, slot);
												}}
												type="button"
											>
												{slot}
											</button>
										))}
									</span>
								) : (
									<button
										className="rn-btn rn-btn--go rn-btn--sm"
										disabled={short}
										onClick={() =>
											item.targetSlot === "melee"
												? onBuySpell(item, "melee")
												: setChoosing(item.id)
										}
										title={
											short
												? `You need ${formatNumber(item.costSpellShards - spellShards)} more shards`
												: undefined
										}
										type="button"
									>
										Buy
									</button>
								)}
							</span>
						</article>
					);
				})}
			</div>
		</>
	);
}
