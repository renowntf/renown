"use client";

// The Locker's backpack: the hat class filter and the grid of items for the
// open kind, walked with the arrow keys. The Store's cosmetics shelf is the
// same grid of what is for sale (locker-view-state.ts).

import Image from "next/image";
import type { CSSProperties } from "react";
import { sentenceCase } from "@/lib/sentence-case";
import {
	isWorn,
	KIND_LABELS,
	QUALITY_INK,
	QUALITY_WORDS,
} from "../cosmetics/types";
import { NewMark } from "../shell/new-mark";
import { useMarks } from "../shell/new-marks";
import { newMarkProps } from "../shell/new-marks-touch";
import { SkelLines } from "../skeleton-bars";
import { isSoundId } from "../sound";
import { BarAmount } from "../tf-backpack-art";
import {
	CosmeticTip,
	focusTip,
	ITEM_TIP_ID,
	ITEM_TIP_ROOM,
	pointTip,
} from "./item-tip";
import { ItemArt, Padlock } from "./locker-view-art";
import { HAT_CLASSES, hasClassFilter, priceOf } from "./locker-view-items";
import type { LockerState } from "./locker-view-state";
import { cosmeticThing } from "./new-things";
import { CLASS_ICON_URLS } from "./shared";
import { useSlotTip } from "./slot-tip";
import { openStore } from "./store-nav";

/** The catalog on its way: rows of the grid (skeleton-bars.tsx). */
const CATALOG_WAIT = ["100%", "100%", "62%"] as const;

export function LockerPack({
	authenticated,
	locker,
}: {
	authenticated: boolean;
	locker: LockerState;
}) {
	const {
		catalog,
		catalogAnswer,
		equipped,
		gridRef,
		has,
		hatFilter,
		inStore,
		items,
		kind,
		kindHave,
		me,
		mode,
		onGridKey,
		playNoise,
		select,
		selected,
		setHatFilter,
		setHoveredId,
	} = locker;
	const marks = useMarks().fresh;
	// TF2's info box over the item the mouse rests on (item-tip.tsx). The
	// picked item has its detail card under the shelf, so it needs none.
	const tips = useSlotTip(ITEM_TIP_ROOM);
	return (
		<>
			{hasClassFilter(kind) ? (
				// biome-ignore lint/a11y/useSemanticElements: a fieldset cannot be a flex row of chips
				<div aria-label="Class" className="lk-classes" role="group">
					<button
						aria-pressed={hatFilter === "all"}
						className="lk-class lk-class--all"
						onClick={() => setHatFilter("all")}
						type="button"
					>
						All
					</button>
					{HAT_CLASSES.map((entry) => (
						<button
							aria-label={sentenceCase(entry)}
							aria-pressed={hatFilter === entry}
							className="lk-class"
							data-sound={`class-${entry}`}
							key={entry}
							onClick={() => setHatFilter(entry)}
							title={sentenceCase(entry)}
							type="button"
						>
							<Image
								alt=""
								height={30}
								src={CLASS_ICON_URLS[entry] ?? ""}
								unoptimized
								width={30}
							/>
						</button>
					))}
				</div>
			) : null}

			<div className="lk-pack">
				<p className="lk-pack__head">
					<b>{KIND_LABELS[kind]}</b>
					{catalog ? (
						<small>
							{mode === "shop"
								? me && kindHave.have > 0
									? `${kindHave.total - kindHave.have} for sale, ${kindHave.have} owned`
									: `${kindHave.total} for sale`
								: me
									? `${kindHave.have} of ${kindHave.total} owned`
									: `${kindHave.total} in the catalog`}
						</small>
					) : null}
				</p>
				{catalogAnswer.status === "loading" ? (
					<SkelLines
						className="lk-wait"
						height={64}
						label="Opening the Mann Co. Catalog"
						widths={CATALOG_WAIT}
					/>
				) : catalogAnswer.status === "ready" ? (
					items.length === 0 && (mode === "shop" || inStore === 0) ? (
						<p className="lk-empty">
							{hasClassFilter(kind) && hatFilter !== "all"
								? `No ${sentenceCase(hatFilter)} ${kind === "hat" ? "hats" : "Australium weapons"} ${mode === "shop" ? "for sale" : "yet"}.`
								: mode === "shop"
									? "Nothing of this kind is for sale."
									: "Nothing here yet."}
						</p>
					) : (
						// biome-ignore lint/a11y/useSemanticElements: a 2D backpack grid of options, walked with the arrow keys
						<div
							aria-label={`${KIND_LABELS[kind]} items`}
							className="lk-grid"
							id="lk-grid"
							onKeyDown={onGridKey}
							onPointerLeave={() => {
								setHoveredId(null);
								tips.hide();
							}}
							ref={gridRef}
							role="listbox"
							tabIndex={-1}
						>
							{items.map((item) => {
								const mine = authenticated ? has(item) : false;
								// Came since the merc last looked: the game's "!".
								const fresh =
									mode === "locker" &&
									mine &&
									marks.has(cosmeticThing(item.id));
								const on = isWorn(equipped, item);
								const isSelected = item.id === selected?.id;
								const price = priceOf(item);
								// In the Store a price is a price, not a lock.
								const locked = mode === "locker" && authenticated && !mine;
								return (
									<div className="lk-slot" key={item.id}>
										<button
											aria-describedby={
												tips.tip?.id === item.id && !isSelected
													? ITEM_TIP_ID
													: undefined
											}
											aria-label={`${item.name}, ${QUALITY_WORDS[item.quality]}${on ? ", equipped" : mine ? ", owned" : mode === "shop" ? ", for sale" : ", locked"}`}
											aria-selected={isSelected}
											className="lk-cell"
											data-equipped={on}
											data-locked={locked}
											data-owned={
												mode === "shop" ? mine : mine || !authenticated
											}
											data-sound={
												item.kind === "title" ||
												item.kind === "nameplate" ||
												item.kind === "backdrop" ||
												item.kind === "banner"
													? "item-paper"
													: "item-pick"
											}
											data-sound-hover="item-hover"
											onBlur={tips.hide}
											onClick={() => {
												tips.hide();
												select(item);
											}}
											onFocus={(event) => {
												setHoveredId(null);
												focusTip(tips, item.id, event);
											}}
											onPointerEnter={(event) => {
												setHoveredId(item.id);
												pointTip(tips, item.id, event);
											}}
											onPointerLeave={tips.hide}
											role="option"
											style={
												{
													"--quality": QUALITY_INK[item.quality],
												} as CSSProperties
											}
											tabIndex={isSelected ? 0 : -1}
											type="button"
											{...newMarkProps(fresh, cosmeticThing(item.id))}
										>
											{fresh ? <NewMark thing /> : null}
											<ItemArt item={item} />
											<span className="lk-cell__name">{item.name}</span>
											{mode === "shop" ? (
												mine ? (
													<span className="lk-cell__cost lk-cell__cost--owned">
														Owned
													</span>
												) : price === null ? null : (
													<span className="lk-cell__cost">
														<BarAmount amount={price} className="lk-bars" />
													</span>
												)
											) : authenticated && !mine ? (
												<span className="lk-cell__cost">
													<Padlock />
													{price === null ? (
														item.source.kind === "earned" ? (
															<small>Earned by: {item.source.how}</small>
														) : null
													) : (
														<BarAmount amount={price} className="lk-bars" />
													)}
												</span>
											) : !authenticated && price !== null ? (
												<span className="lk-cell__cost">
													<BarAmount amount={price} className="lk-bars" />
												</span>
											) : null}
											{on && mode === "locker" ? (
												<i className="lk-cell__on">Equipped</i>
											) : null}
											{item.kind === "australium" && authenticated && mine ? (
												<i className="lk-cell__on">Gold in game</i>
											) : null}
										</button>
										{item.kind === "noisemaker" ? (
											<button
												aria-label={`Play ${item.name}`}
												className="lk-play"
												data-sound="none"
												disabled={!(item.sound && isSoundId(item.sound))}
												onClick={() => playNoise(item)}
												tabIndex={-1}
												title={
													item.sound && isSoundId(item.sound)
														? `Play ${item.name}`
														: "This sound is not on the site yet"
												}
												type="button"
											>
												<svg aria-hidden="true" viewBox="0 0 12 12">
													<path d="M3 1.5v9l7.5-4.5z" />
												</svg>
											</button>
										) : null}
									</div>
								);
							})}
							{mode === "locker" && inStore > 0 ? (
								<div className="lk-slot">
									<button
										className="lk-cell lk-cell--store"
										onClick={() => openStore(kind)}
										type="button"
									>
										<span className="lk-cell__more">+{inStore}</span>
										<span className="lk-cell__name">
											{inStore === 1 ? "One more" : `${inStore} more`} in the
											Store
										</span>
									</button>
								</div>
							) : null}
						</div>
					)
				) : (
					<p className="lk-empty" role="status">
						The catalog is closed right now. Try again soon.
					</p>
				)}
				{tips.tip?.id === selected?.id ? null : (
					<CosmeticTip
						items={items}
						mine={(item) => (authenticated ? has(item) : false)}
						tips={tips}
					/>
				)}
			</div>
		</>
	);
}
