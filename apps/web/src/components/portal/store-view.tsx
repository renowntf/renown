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

import { playerFacing } from "../playlist-data";

import {
	AUSTRALIUM_BAR_IMAGE_URL,
	AuthStrip,
	Brief,
	Coin,
	formatNumber,
	Rule,
	SPELLBOOK_IMAGE_URL,
} from "./shared";

const WEAPON_SLOTS: readonly WeaponSlot[] = ["primary", "secondary", "melee"];

function OfferArt({ item }: { item: ShopItem }) {
	if (item.kind === "australium") {
		return (
			<Image
				alt=""
				height={120}
				src={AUSTRALIUM_BAR_IMAGE_URL}
				unoptimized
				width={160}
			/>
		);
	}
	if (item.kind === "season-pass") {
		return (
			<Image
				alt=""
				height={120}
				src="/assets/tf2/casual-tier6.png"
				unoptimized
				width={160}
			/>
		);
	}
	return <Coin glyph="star" />;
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
	async function purchase(slug: string) {
		if (!authenticated) {
			toast.error("Sign in with Steam to buy from Mann Co.");
			return;
		}
		try {
			await authClient.checkout({ slug });
		} catch {
			toast.error("Checkout is not set up on this server yet");
		}
	}
	const offers = snapshot.shopItems.filter(
		(item) => item.kind !== "subscription"
	);

	return (
		<div className="rn-view">
			<Brief
				label="Spell Shards"
				value={authenticated ? formatNumber(spellShards) : "Sign in"}
			>
				Everything on this shelf is cosmetic. Nothing here adds damage, health
				or upgrades. Credits are XP, and tokens and ducks only come from
				playing.
			</Brief>
			{authenticated ? null : <AuthStrip what="buy from Mann Co." />}

			<section className="rn-paper st-pass">
				<div>
					<p className="st-pass__label">Renown Pass</p>
					<h2>More contracts, more style</h2>
					<p>
						Six extra season contract slots, a new title every month and the
						premium cosmetic track. It never gives tokens, upgrades or combat
						stats.
					</p>
					<button
						className="rn-btn rn-btn--go"
						onClick={() => purchase("renown-pass")}
						type="button"
					>
						Get the pass
						<small>$9 a month</small>
					</button>
				</div>
				<span className="rn-seal st-pass__seal">
					<span>
						Pass<small>Season</small>
					</span>
				</span>
			</section>

			<section>
				<Rule note="Bought with Spell Shards, never with money">
					Weapon spells
				</Rule>
				<p className="rn-lede">
					You earn Spell Shards every time you level up. Spend them to put one
					Halloween spell on a weapon slot.
				</p>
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
				<div className="st-grid">
					{snapshot.spellShop.map((item) => {
						const owned = ownedSpellItems.has(item.id);
						return (
							<article className="rn-paper rn-offer" key={item.id}>
								<span className="rn-offer__art">
									<Image
										alt=""
										height={120}
										src={SPELLBOOK_IMAGE_URL}
										unoptimized
										width={160}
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
								<p className="rn-offer__text">
									{playerFacing(item.description)}
								</p>
								<span className="rn-offer__stub">
									<span>
										<b>{formatNumber(item.costSpellShards)}</b> shards
									</span>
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
								</span>
							</article>
						);
					})}
				</div>
			</section>

			<section aria-label="Mann Co. shelf">
				<Rule note="This rotation">Mann Co. shelf</Rule>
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
							<p className="rn-offer__text">
								{playerFacing(item.description)}
								{"bars" in item
									? ` ${formatNumber(item.bars)} Australium Bars.`
									: ""}
							</p>
							<span className="rn-offer__stub">
								<b>{item.price}</b>
								<button
									className="rn-btn rn-btn--go rn-btn--sm"
									onClick={() => purchase(item.slug)}
									type="button"
								>
									Buy
								</button>
							</span>
						</article>
					))}
				</div>
			</section>
		</div>
	);
}
