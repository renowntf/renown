"use client";

// The picked item's detail: its quality, source, price and the buy, equip
// and play buttons. In the Locker you wear what you have; in the Store you
// buy, and an item you have points back to the Locker.

import { type SeasonConfig, seasonKeyLabel } from "@renown/game-data";
import type { CSSProperties } from "react";
import {
	itemActionsShown,
	lockerRefusal,
	type MeState,
} from "../cosmetics/me-words";
import { type CosmeticItem, QUALITY_INK } from "../cosmetics/types";
import { isSoundId } from "../sound";
import { BarAmount, barsLabel } from "../tf-backpack-art";
import { CustomTitleForm, type OwnTitle } from "./custom-title";
import { ItemArt } from "./locker-view-art";
import {
	alsoEarnedLine,
	hasClassFilter,
	priceOf,
	qualityKindParts,
	sourceLine,
	wornBy,
} from "./locker-view-items";
import type { LockerMode } from "./locker-view-state";
import { PoseUpgrade } from "./pose-upgrade";
import { openLoadout, openStore } from "./store-nav";

export function Detail({
	authenticated,
	bars,
	busy,
	equipped,
	item,
	meReady,
	mine,
	mode = "locker",
	note,
	onBuy,
	onEquip,
	onPlay,
	ownTitle,
	season,
}: {
	authenticated: boolean;
	/** Your Australium bars. */
	bars: number;
	busy: boolean;
	equipped: boolean;
	item: CosmeticItem;
	meReady: MeState;
	mine: boolean;
	mode?: LockerMode;
	note: string | null;
	onBuy: (item: CosmeticItem, button: HTMLButtonElement) => void;
	onEquip: (item: CosmeticItem, on: boolean, button: HTMLButtonElement) => void;
	onPlay: (item: CosmeticItem) => void;
	/** Set for the merc's own custom title: where they write it. */
	ownTitle?: OwnTitle;
	/** The running season, from the season config, to name its items. */
	season: Pick<SeasonConfig, "id" | "label">;
}) {
	const price = priceOf(item);
	const words = qualityKindParts(item);
	let reason: string | null = null;
	if (!authenticated) {
		reason = "Sign in with Steam to buy";
	} else if (meReady !== "ready" && meReady !== "steam") {
		reason = lockerRefusal(meReady);
	} else if (price !== null && price > bars) {
		reason = `You need ${barsLabel(price - bars)} more`;
	}
	const seasonWords = item.season ? seasonKeyLabel(item.season, season) : null;
	const playable =
		item.kind === "noisemaker" && item.sound && isSoundId(item.sound);

	return (
		<article aria-label={`${item.name} details`} className="lk-detail">
			<div className="lk-detail__art">
				<ItemArt item={item} />
			</div>
			<div className="lk-detail__text">
				<h3>{item.name}</h3>
				<p className="lk-detail__kind">
					<span
						className="cos-quality"
						data-on="cream"
						style={{ "--quality": QUALITY_INK[item.quality] } as CSSProperties}
					>
						{words.quality || words.kind}
					</span>
					{words.quality ? ` ${words.kind}` : ""}
					{hasClassFilter(item.kind) ? ` · ${wornBy(item)}` : ""}
					{seasonWords ? ` · ${seasonWords}` : ""}
				</p>
				<p className="lk-detail__blurb">{item.blurb}</p>
				{item.limit ? (
					<p className="lk-detail__blurb lk-detail__limit">{item.limit}</p>
				) : null}
				<p className="lk-detail__source">
					{item.source.kind === "bars" ? (
						<>
							Mann Co. Catalog{" "}
							<BarAmount amount={item.source.bars} className="lk-bars" />
						</>
					) : (
						sourceLine(item)
					)}
				</p>
				{alsoEarnedLine(item) ? (
					<p className="lk-detail__source lk-detail__earn">
						{alsoEarnedLine(item)}
					</p>
				) : null}
				{ownTitle ? (
					<CustomTitleForm busy={busy} title={ownTitle} worn={equipped} />
				) : null}
				<div className="lk-detail__actions">
					{playable ? (
						<button
							className="rn-btn rn-btn--sm"
							data-sound="none"
							onClick={() => onPlay(item)}
							type="button"
						>
							Play
						</button>
					) : null}
					{mine && mode === "shop" ? (
						<>
							<small className="lk-detail__why">
								{equipped
									? "Yours, and you are wearing it."
									: "Yours. Wear it in your Loadout."}
							</small>
							<button
								className="rn-btn rn-btn--sm"
								onClick={() => openLoadout(item.kind, item.id)}
								type="button"
							>
								{equipped ? "Open your Loadout" : "Wear it in your Loadout"}
							</button>
						</>
					) : !mine && mode === "locker" && price !== null ? (
						<button
							className="rn-btn rn-btn--sm rn-btn--go"
							onClick={() => openStore(item.kind)}
							type="button"
						>
							Buy in the Store
						</button>
					) : mine ? (
						equipped ? (
							<button
								className="rn-btn rn-btn--sm"
								data-sound="item-drop"
								disabled={busy}
								onClick={(event) => onEquip(item, false, event.currentTarget)}
								type="button"
							>
								Unequip
							</button>
						) : ownTitle && !ownTitle.kept ? null : (
							<button
								className="rn-btn rn-btn--sm rn-btn--go"
								data-sound="item-pick"
								disabled={busy}
								onClick={(event) => onEquip(item, true, event.currentTarget)}
								type="button"
							>
								Equip
							</button>
						)
					) : (
						<BuyControl
							busy={busy}
							item={item}
							meReady={meReady}
							onBuy={onBuy}
							price={price}
							reason={reason}
						/>
					)}
				</div>
				{note ? (
					<p aria-live="polite" className="lk-detail__note" role="status">
						{note}
					</p>
				) : null}
				{item.kind === "pose" ? (
					<PoseUpgrade authenticated={authenticated} item={item} />
				) : null}
			</div>
		</article>
	);
}

/**
 * An item that is not yours: nothing while the screen's one ask stands in
 * (itemActionsShown, the link-Steam rule), else the buy button and why it
 * is off, or the sign-in line for an item with no price.
 */
function BuyControl({
	busy,
	item,
	meReady,
	onBuy,
	price,
	reason,
}: {
	busy: boolean;
	item: CosmeticItem;
	meReady: MeState;
	onBuy: (item: CosmeticItem, button: HTMLButtonElement) => void;
	price: number | null;
	reason: string | null;
}) {
	if (!itemActionsShown(meReady)) {
		return null;
	}
	if (price === null) {
		return item.source.kind === "earned" ? null : (
			<small className="lk-detail__why">Sign in to equip it</small>
		);
	}
	return (
		<>
			<button
				aria-describedby={reason ? "lk-buy-reason" : undefined}
				className="rn-btn rn-btn--sm rn-btn--go"
				data-sound="cart"
				disabled={busy || reason !== null}
				onClick={(event) => onBuy(item, event.currentTarget)}
				type="button"
			>
				Buy for <BarAmount amount={price} />
			</button>
			{reason ? (
				<small className="lk-detail__why" id="lk-buy-reason">
					{reason}
				</small>
			) : null}
		</>
	);
}
