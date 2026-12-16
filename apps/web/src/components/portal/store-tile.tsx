"use client";

// One good on a Mann Co. shelf, as TF2's store draws it: a dark tile with the
// item's picture, its price in the corner and a yellow NEW! flag on an item
// of the running season. A tile you own says so in place of the price.

import type { CSSProperties } from "react";

import { QUALITY_INK } from "../cosmetics/types";
import { NewMark } from "../shell/new-mark";
import { newMarkProps } from "../shell/new-marks-touch";
import { focusTip, ITEM_TIP_ID, pointTip } from "./item-tip";
import { ItemArt } from "./locker-view-art";
import { storeThing } from "./new-things";
import type { StoreGood } from "./store-goods";
import type { SlotTips } from "./slot-tip";
import { priceWords, StorePrice } from "./store-price";
import { TauntArt } from "./store-taunts";

/** The good's picture: the item's backpack art, or the taunt's film frame. */
export function GoodArt({ good }: { good: StoreGood }) {
	if (good.taunt) {
		return (
			<span aria-hidden="true" className="mc-art mc-art--taunt">
				<TauntArt taunt={good.taunt} />
			</span>
		);
	}
	return good.item ? (
		<span aria-hidden="true" className="mc-art">
			<ItemArt item={good.item} />
		</span>
	) : null;
}

/** The colour TF2 writes the good's name in: its quality's. */
export function goodInk(good: StoreGood): string {
	return good.quality ? QUALITY_INK[good.quality] : QUALITY_INK.unique;
}

export function StoreTile({
	fresh = false,
	good,
	inCart,
	onOpen,
	owned,
	tips,
}: {
	/** On the shelves since the merc last looked: the game's "!". */
	fresh?: boolean;
	good: StoreGood;
	inCart: boolean;
	onOpen: (good: StoreGood) => void;
	owned: boolean;
	/** The shelf's info box, opened by pointing at the tile (item-tip.tsx). */
	tips?: SlotTips;
}) {
	let state = "sale";
	if (owned) {
		state = "owned";
	} else if (inCart) {
		state = "cart";
	}
	return (
		<button
			aria-describedby={tips?.tip?.id === good.id ? ITEM_TIP_ID : undefined}
			aria-label={`${good.name}, ${owned ? "owned" : priceWords(good.bars)}${inCart ? ", in your cart" : ""}`}
			className="mc-tile"
			data-sound={good.taunt ? "item-paper" : "item-pick"}
			data-sound-hover="item-hover"
			data-state={state}
			data-testid={
				good.taunt ? `store-taunt-${good.taunt.id}` : `store-item-${good.id}`
			}
			data-type={good.type}
			onBlur={tips?.hide}
			onClick={() => {
				// The Store's look at the good says it all: the box makes way.
				tips?.hide();
				onOpen(good);
			}}
			onFocus={(event) => (tips ? focusTip(tips, good.id, event) : undefined)}
			onPointerEnter={(event) =>
				tips ? pointTip(tips, good.id, event) : undefined
			}
			onPointerLeave={tips?.hide}
			style={{ "--quality": goodInk(good) } as CSSProperties}
			type="button"
			{...newMarkProps(fresh, storeThing(good.id))}
		>
			{good.isNew && !owned ? <i className="mc-new">New!</i> : null}
			{fresh ? <NewMark thing /> : null}
			{inCart ? <i className="mc-tile__cart">In cart</i> : null}
			<GoodArt good={good} />
			<span className="mc-tile__name">{good.name}</span>
			{owned ? (
				<span className="mc-tile__owned">Owned</span>
			) : (
				<StorePrice bars={good.bars} />
			)}
		</button>
	);
}
