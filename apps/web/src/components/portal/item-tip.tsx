"use client";

// TF2's info box over an item on the Mann Co. shelves and on the Loadout's
// item shelves: the name in its quality's colour, what kind of item it is,
// its line and how to get it. A mouse or the keyboard resting on a slot opens
// it (info-tip.tsx draws the box, slot-tip.ts places it). A finger has no
// hover: its tap already opens the Store's look at the good, or the item's
// detail card under the shelf, which say the same and more.

import type { CSSProperties, FocusEvent, PointerEvent } from "react";

import {
	type CosmeticItem,
	QUALITY_INK,
	QUALITY_WORDS,
} from "../cosmetics/types";
import { InfoTip } from "../info-tip";
import { tauntReachLabel } from "../lobby/taunt-classes";
import {
	alsoEarnedLine,
	hasClassFilter,
	KIND_ONE,
	sourceLine,
	wornBy,
} from "./locker-view-items";
import type { SlotTips } from "./slot-tip";
import type { StoreGood } from "./store-goods";
import { priceWords } from "./store-price";

/** The box's id, for the slot's aria-describedby while it is open. */
export const ITEM_TIP_ID = "rn-item-tip";

/** The room a box needs under its slot before it opens above it. */
export const ITEM_TIP_ROOM = 250;

/** A mouse or a pen came onto the slot: its box opens. A finger does not. */
export function pointTip(
	tips: SlotTips,
	id: string,
	event: PointerEvent<HTMLElement>
) {
	if (event.pointerType !== "touch") {
		tips.show(id, event.currentTarget);
	}
}

/** The keyboard came onto the slot: its box opens. A click's focus does not. */
export function focusTip(
	tips: SlotTips,
	id: string,
	event: FocusEvent<HTMLElement>
) {
	if (event.currentTarget.matches(":focus-visible")) {
		tips.show(id, event.currentTarget);
	}
}

/** "Genuine Hat · Soldier, Demoman": the line under the name. */
function kindLine(item: CosmeticItem): string {
	const kind = `${QUALITY_WORDS[item.quality]} ${KIND_ONE[item.kind]}`;
	return hasClassFilter(item.kind) ? `${kind} · ${wornBy(item)}` : kind;
}

function TipBox({
	how,
	ink,
	kind,
	line,
	name,
	tips,
}: {
	how: readonly string[];
	ink: string;
	kind: string;
	line: string;
	name: string;
	tips: SlotTips;
}) {
	return (
		<InfoTip
			className="rn-item-tip"
			id={ITEM_TIP_ID}
			style={{ "--quality": ink } as CSSProperties}
			tips={tips}
			title={name}
		>
			{kind ? <span>{kind}</span> : null}
			{line ? <p>{line}</p> : null}
			{how.map((words) => (
				<small className="rn-item-tip__how" key={words}>
					{words}
				</small>
			))}
		</InfoTip>
	);
}

/** The box of the Store good pointed at: its price, or that it is yours. */
export function StoreGoodTip({
	goods,
	owned,
	tips,
}: {
	goods: readonly StoreGood[];
	owned: (good: StoreGood) => boolean;
	tips: SlotTips;
}) {
	const id = tips.tip?.id;
	const good = id ? goods.find((entry) => entry.id === id) : null;
	if (!good) {
		return null;
	}
	const mine = owned(good);
	const earn = good.item ? alsoEarnedLine(good.item) : null;
	const how = [mine ? "Yours" : priceWords(good.bars)];
	if (!mine && earn) {
		how.push(earn);
	}
	return (
		<TipBox
			how={how}
			ink={good.quality ? QUALITY_INK[good.quality] : QUALITY_INK.unique}
			kind={
				good.taunt
					? `Taunt · ${tauntReachLabel(good.taunt)}`
					: good.item
						? kindLine(good.item)
						: ""
			}
			line={good.blurb}
			name={good.name}
			tips={tips}
		/>
	);
}

/** The box of the Loadout item pointed at: how to get it, if not yours. */
export function CosmeticTip({
	items,
	mine,
	tips,
}: {
	items: readonly CosmeticItem[];
	mine: (item: CosmeticItem) => boolean;
	tips: SlotTips;
}) {
	const id = tips.tip?.id;
	const item = id ? items.find((entry) => entry.id === id) : null;
	if (!item) {
		return null;
	}
	const how: string[] = [];
	if (!mine(item)) {
		how.push(sourceLine(item));
		const earn = alsoEarnedLine(item);
		if (earn) {
			how.push(earn);
		}
	}
	return (
		<TipBox
			how={how}
			ink={QUALITY_INK[item.quality]}
			kind={kindLine(item)}
			line={item.blurb}
			name={item.name}
			tips={tips}
		/>
	);
}
