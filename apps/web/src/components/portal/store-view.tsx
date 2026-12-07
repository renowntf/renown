"use client";

// Store: everything you can buy, in one place, one section per thing.
//   Taunts       TF2's taunts, for metal (store-taunts.tsx), only while the
//                Catalog lists a taunt
//   Cosmetics    the Mann Co. Catalog: paints, hats, frames and the rest, for
//                metal (the Locker's board in shop mode); titles are earned,
//                never sold
//   Weapon spells   bought with earned Spell Shards
//   Mann Co.     the Renown Pass and the money shelf, only while the server
//                lists something on sale
// The Locker and the lobby's taunt panel are where you wear what you own;
// they send you here to buy (store-nav.ts). Everything here is cosmetic.

import type {
	PortalSnapshot,
	ShopItem,
	SpellShopItem,
	WeaponSlot,
} from "@renown/game-data";
import Image from "next/image";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { authClient } from "@/lib/auth-client";

import { useTauntSources } from "../cosmetics/catalog-store";
import { meStateOf, purseWords } from "../cosmetics/me-words";
import { useMyCosmetics } from "../cosmetics/my-cosmetics";
import { COSMETIC_KINDS, type CosmeticKind } from "../cosmetics/types";
import { catalogHasTaunts } from "../lobby/taunt-offers";
import { failPurchaseFx, TickingBalance } from "../purchase/purchase-receipt";
import { playSound } from "../sound";
import { LockerView } from "./locker-view";
import { MetalBars } from "./locker-view-metal";
import type { LockerYou } from "./locker-view-state";
import {
	AuthStrip,
	Coin,
	formatNumber,
	Rule,
	shopArt,
	spellArt,
} from "./shared";
import {
	PORTAL_GO_EVENT,
	type StoreSection,
	storePlace,
	storeSections,
} from "./store-nav";
import { StoreTaunts } from "./store-taunts";

const WEAPON_SLOTS: readonly WeaponSlot[] = ["primary", "secondary", "melee"];

/** Each section's tab: its name, what it is paid with, and one line. */
const SECTIONS: Readonly<
	Record<StoreSection, { blurb: string; pay: string; title: string }>
> = {
	cosmetics: {
		blurb:
			"Paints, hats, frames and the rest of the Mann Co. Catalog. What you buy goes to your Locker, where you wear it.",
		pay: "Metal",
		title: "Cosmetics",
	},
	"mann-co": {
		blurb: "The Renown Pass and Mann Co.'s own shelf.",
		pay: "Money",
		title: "Mann Co.",
	},
	spells: {
		blurb:
			"Halloween spells for your weapons. Spell Shards drop in play; a spell stays on the weapon you put it on.",
		pay: "Spell Shards",
		title: "Weapon spells",
	},
	taunts: {
		blurb:
			"TF2's taunts. What you buy goes on your taunt bar; try a taunt on your merc and arrange the bar in the lobby.",
		pay: "Metal",
		title: "Taunts",
	},
};

function isKind(value: string | null): value is CosmeticKind {
	return (
		value !== null && (COSMETIC_KINDS as readonly string[]).includes(value)
	);
}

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
	you,
}: {
	authenticated: boolean;
	onBuySpell: (item: SpellShopItem, slot: WeaponSlot) => void;
	onSpellSlotChange: (slot: WeaponSlot) => void;
	ownedSpellItems: ReadonlySet<string>;
	snapshot: PortalSnapshot;
	spellShards: number;
	spellSlot: WeaponSlot;
	you?: LockerYou;
}) {
	// Only what the server lists as on sale. The pass and the shelf are not
	// drawn at all while nothing can be bought and delivered.
	const pass = snapshot.shopItems.find((item) => item.kind === "subscription");
	const offers = snapshot.shopItems.filter(
		(item) => item.kind !== "subscription"
	);
	const tauntSources = useTauntSources();
	const sections = storeSections({
		shelf: pass !== undefined || offers.length > 0,
		taunts: catalogHasTaunts(tauntSources),
	});

	const { answer: mine } = useMyCosmetics(authenticated);
	const me = mine.status === "ready" ? mine.data : null;

	// The open section and cosmetic kind live in the address's hash, so a
	// link from the Locker or the lobby opens the right shelf.
	const [section, setSection] = useState<StoreSection>("taunts");
	const [kind, setKind] = useState<CosmeticKind | null>(null);
	useEffect(() => {
		function read() {
			const place = storePlace(window.location.hash);
			if (place.section) {
				setSection(place.section);
				setKind(isKind(place.kind) ? place.kind : null);
			}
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
	const open = sections.includes(section) ? section : (sections[0] ?? section);

	function pick(next: StoreSection) {
		setSection(next);
		setKind(null);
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
			toast.error("Checkout is not set up on this server yet");
		}
	}

	return (
		<div className="rn-view st">
			{authenticated ? null : <AuthStrip what="buy from Mann Co." />}

			<div className="st-folder">
				<header className="st-head">
					<div aria-label="Store sections" className="st-tabs" role="tablist">
						{sections.map((entry) => (
							<button
								aria-controls="st-panel"
								aria-selected={entry === open}
								className="st-tab"
								data-section={entry}
								data-testid={`store-tab-${entry}`}
								key={entry}
								onClick={() => pick(entry)}
								role="tab"
								type="button"
							>
								<b>{SECTIONS[entry].title}</b>
								<small className="st-tab__pay">{SECTIONS[entry].pay}</small>
							</button>
						))}
					</div>
					<dl className="st-purse">
						<div>
							<dt>Your metal</dt>
							<dd>
								{me ? (
									<MetalBars all scrap={me.metalScrap} />
								) : (
									<span className="st-purse__none">
										{purseWords(authenticated, meStateOf(mine))}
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

				<section
					aria-label={SECTIONS[open].title}
					className="st-panel"
					data-section={open}
					id="st-panel"
					role="tabpanel"
				>
					<p className="st-blurb">{SECTIONS[open].blurb}</p>

					{open === "taunts" ? (
						<StoreTaunts authenticated={authenticated} />
					) : null}

					{open === "cosmetics" ? (
						<LockerView
							authenticated={authenticated}
							initialKind={kind ?? "paint"}
							key={kind ?? "paint"}
							mode="shop"
							you={you}
						/>
					) : null}

					{open === "spells" ? (
						<>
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
														disabled={
															owned || spellShards < item.costSpellShards
														}
														onClick={() =>
															onBuySpell(
																item,
																item.targetSlot === "melee"
																	? "melee"
																	: spellSlot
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
						</>
					) : null}

					{open === "mann-co" ? (
						<>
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
			</div>
		</div>
	);
}
