"use client";

// The Store's Spells shelf: each spell imprint with its price in Australium
// bars, drawn as every other price in the store (StorePrice). How it sells
// comes from spellShelf (store-shelves.ts):
//   "buy"      Buy asks which weapon (a melee-only spell goes on the melee
//              weapon), and a spell the web ledger holds says Owned
//   "in-game"  the prices and one line naming the game's menu, no button;
//              no Owned either, because the game server keeps that ledger
//              and does not report imprints bought in game to the API

import {
	type PortalSnapshot,
	SPELL_SHOP_IN_GAME_LINE,
	type SpellShopItem,
	type WeaponSlot,
} from "@renown/game-data";
import Image from "next/image";
import { useState } from "react";

import { spellArt } from "./shared";
import { priceWords, StorePrice } from "./store-price";
import type { SpellShelfMode } from "./store-shelves";

const WEAPON_SLOTS: readonly WeaponSlot[] = ["primary", "secondary", "melee"];

export function SpellShelf({
	bars,
	mode,
	onBuySpell,
	ownedSpellItems,
	snapshot,
}: {
	/** The wallet's Australium bars. */
	bars: number;
	mode: SpellShelfMode;
	onBuySpell: (item: SpellShopItem, slot: WeaponSlot) => void;
	ownedSpellItems: ReadonlySet<string>;
	snapshot: PortalSnapshot;
}) {
	const [choosing, setChoosing] = useState<string | null>(null);
	return (
		<>
			<p className="st-blurb">
				Halloween spells for your weapons, paid with Australium bars you earn in
				play. A spell stays on the weapon you buy it for.
			</p>
			{mode === "in-game" ? (
				<p className="st-blurb st-spell-where">{SPELL_SHOP_IN_GAME_LINE}</p>
			) : null}
			<div className="st-grid">
				{snapshot.spellShop.map((item) => (
					<article
						className="rn-paper rn-offer"
						data-spell={item.id}
						key={item.id}
					>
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
							<StorePrice bars={item.costBars} />
							{mode === "buy" ? (
								<SpellBuy
									bars={bars}
									choosing={choosing === item.id}
									item={item}
									onBuySpell={onBuySpell}
									onChoose={setChoosing}
									owned={ownedSpellItems.has(item.id)}
								/>
							) : null}
						</span>
					</article>
				))}
			</div>
		</>
	);
}

/** Owned, the weapon picker, or Buy (off while the bars fall short). */
function SpellBuy({
	bars,
	choosing,
	item,
	onBuySpell,
	onChoose,
	owned,
}: {
	bars: number;
	choosing: boolean;
	item: SpellShopItem;
	onBuySpell: (item: SpellShopItem, slot: WeaponSlot) => void;
	onChoose: (id: string | null) => void;
	owned: boolean;
}) {
	if (owned) {
		return <span>Owned</span>;
	}
	if (choosing && item.targetSlot !== "melee") {
		return (
			<span className="st-spell-slots">
				{WEAPON_SLOTS.map((slot) => (
					<button
						className="rn-btn rn-btn--go rn-btn--sm"
						key={slot}
						onClick={() => {
							onChoose(null);
							onBuySpell(item, slot);
						}}
						type="button"
					>
						{slot}
					</button>
				))}
			</span>
		);
	}
	const short = bars < item.costBars;
	return (
		<button
			className="rn-btn rn-btn--go rn-btn--sm"
			disabled={short}
			onClick={() =>
				item.targetSlot === "melee"
					? onBuySpell(item, "melee")
					: onChoose(item.id)
			}
			title={
				short ? `You need ${priceWords(item.costBars - bars)} more` : undefined
			}
			type="button"
		>
			Buy
		</button>
	);
}
