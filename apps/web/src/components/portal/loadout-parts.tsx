"use client";

// The pieces of the Loadout shared by the player's own Loadout screen and the
// read-only loadout on a public profile: the title's chevrons, a weapon tile
// and the last run's Upgrade Station buys. The rules behind them (which
// boxes a class has, the item each shows) are in loadout-rules.ts; the hats
// and miscs worn in TF2 in loadout-tf-cosmetics.tsx. Both are also exported
// here for the screens.

import type { CSSProperties, ReactNode } from "react";

import { withThe } from "@/lib/with-the";

import type { HoldControl } from "./loadout-hold";
import { ItemCard, ItemFactLines } from "./loadout-item-card";
import { type BoxItem, longestWord, type WeaponBox } from "./loadout-rules";
import { TfIcon } from "./loadout-tf-icon";
import { type UpgradeBuy, upgradeInfo, upgradeTitle } from "./loadout-upgrades";

export {
	agoText,
	type BoxItem,
	boxBuys,
	boxItem,
	runWhen,
	STOCK_QUALITY,
	type WeaponBox,
	weaponBoxesFor,
} from "./loadout-rules";
export {
	type TfCosmeticsNote,
	TfCosmeticsPanel,
} from "./loadout-tf-cosmetics";
export { TfIcon } from "./loadout-tf-icon";

/** TF2's two red chevrons, which lead the class name on its loadout. */
export function TitleMark() {
	return (
		<svg aria-hidden="true" className="ld-title__mark" viewBox="0 0 26 20">
			<path d="M3 3l7 7-7 7M15 3l7 7-7 7" />
		</svg>
	);
}

// ---------- The last run ----------

/** One bought upgrade: its Upgrade Station icon and level. */
function UpgradeChip({ buy }: { buy: UpgradeBuy }) {
	const info = upgradeInfo(buy.id);
	const title = upgradeTitle(buy);
	return (
		<li
			className="ld-up"
			data-past={info.max !== undefined && buy.level > info.max}
			title={title}
		>
			{info.icon ? (
				<TfIcon size={32} src={info.icon} />
			) : (
				<span aria-hidden="true" className="ld-up__blank">
					{info.label.charAt(0)}
				</span>
			)}
			<b aria-hidden="true">{buy.level}</b>
			<span className="ld-sr">{title}</span>
		</li>
	);
}

/** The last run's buys for one weapon or the merc, labelled "Last run". */
export function LastRunStrip({
	buys,
	label = "Last run",
	when,
}: {
	buys: readonly UpgradeBuy[];
	label?: string;
	/** The mission and how long ago, once per class. */
	when?: string;
}) {
	return (
		<div className="ld-run">
			<span className="ld-run__label">{label}</span>
			{when ? <span className="ld-run__when">{when}</span> : null}
			{buys.length > 0 ? (
				<ul aria-label={`${label} upgrades`} className="ld-run__list">
					{buys.map((buy) => (
						<UpgradeChip buy={buy} key={buy.id} />
					))}
				</ul>
			) : (
				<span className="ld-run__none">Nothing bought</span>
			)}
		</div>
	);
}

// ---------- One weapon box ----------

/** One weapon, as TF2's loadout shows it: a dark tile, the backpack icon
 * big in the middle and the name under it in the item's quality colour.
 * Under a pointer it opens TF2's item card. */
export function WeaponCard({
	box,
	finish,
	hold,
	item,
	run,
	tokens,
}: {
	box: WeaponBox;
	/** Opens the Renown finishes owned for it (loadout-finishes.tsx); none on
	 * a public profile. */
	finish?: ReactNode;
	/** Puts this weapon in the 3D merc's hands; none on a public profile or
	 * for a weapon he wears rather than holds. */
	hold?: HoldControl;
	item: BoxItem;
	/** The last run's buys for it; undefined hides the strip. */
	run?: readonly UpgradeBuy[];
	/** The Renown token line and pips; none on a public profile. */
	tokens?: ReactNode;
}) {
	return (
		<li
			className="ld-item ld-item--weapon"
			data-real={item.real}
			style={
				{
					"--ld-word": longestWord(item.name),
					"--quality": item.color,
				} as CSSProperties
			}
		>
			<span className="ld-item__slot">{box.label}</span>
			{hold ? (
				<button
					aria-label={`Hold ${withThe(item.name)}`}
					aria-pressed={hold.inHand}
					className="ld-item__hold"
					data-slot={box.tf}
					onClick={hold.onHold}
					type="button"
				>
					{hold.inHand ? "In hand" : "Hold"}
				</button>
			) : null}
			<span className="ld-item__art" data-slot={box.tf}>
				<TfIcon fallback={item.fallbackIcon} size={128} src={item.icon} />
			</span>
			<span className="ld-item__text">
				<b className="ld-item__name">{item.name}</b>
				<ItemFactLines facts={item.facts} />
				{tokens}
				{finish}
			</span>
			{run ? <LastRunStrip buys={run} /> : null}
			<ItemCard facts={item.facts} name={item.name} real={item.real} />
		</li>
	);
}
