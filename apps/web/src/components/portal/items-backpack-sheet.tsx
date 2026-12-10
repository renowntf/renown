"use client";

// The backpack's pages, as TF2 draws them: ten slots across, five down, the
// page buttons under them, the card of the picked item beside them, and the
// item's info box while a slot is pointed at. items-view.tsx owns the search,
// sort and filters and hands over the items they leave.

import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import { createPortal } from "react-dom";

import type { SoundId } from "../sound";
import { BarAmount } from "../tf-backpack-art";
import type { BackpackItem, emptyWords } from "./items-backpack";
import { tipStyle, useSlotTip } from "./slot-tip";

/** One page of the backpack, as TF2 draws it: ten slots across, five down. */
const BACKPACK_CELLS = 50;

export type BackpackSort = "type" | "name" | "count";

export const SORTS: readonly { id: BackpackSort; label: string }[] = [
	{ id: "type", label: "Sort by type" },
	{ id: "name", label: "Sort by name" },
	{ id: "count", label: "Sort by stack size" },
];

export function sortItems(
	items: readonly BackpackItem[],
	sort: BackpackSort
): BackpackItem[] {
	if (sort === "name") {
		return items.toSorted((a, b) => a.label.localeCompare(b.label));
	}
	if (sort === "count") {
		return items.toSorted((a, b) => (b.count ?? 1) - (a.count ?? 1));
	}
	return [...items];
}

/** The pickup sound of an item, as TF2's backpack plays it: a weapon spell
 * clinks like a bottle, a weapon slot token like a weapon. Others follow the
 * shared rules for their kind. */
function pickSound(id: string): SoundId | undefined {
	if (id.startsWith("weapon-spell-")) {
		return "item-bottle";
	}
	return id.startsWith("token-slot:") ? "item-weapon" : undefined;
}

function Inspect({
	empty,
	meltedBars,
	owned,
	selected,
}: {
	empty: ReturnType<typeof emptyWords>;
	meltedBars: number;
	owned: number;
	selected: BackpackItem | undefined;
}) {
	if (!selected) {
		return (
			<aside aria-label="Item details" className="bp-inspect">
				<h2>{empty.title}</h2>
				{empty.hint ? <p>{empty.hint}</p> : null}
				{owned === 0 ? (
					<Link className="rn-btn rn-btn--sm bp-inspect__go" href="/contracts">
						See the contracts
					</Link>
				) : null}
			</aside>
		);
	}
	return (
		<aside aria-label="Item details" className="bp-inspect">
			<span className="bp-inspect__art">
				<Image
					alt=""
					height={170}
					src={selected.image}
					unoptimized
					width={170}
				/>
			</span>
			<p
				className={`bp-inspect__quality bp-inspect__quality--${selected.kind}`}
				data-size={selected.size}
			>
				{selected.quality}
			</p>
			<h2>{selected.label}</h2>
			{selected.detail ? <p>{selected.detail}</p> : null}
			{selected.kind === "heads" && meltedBars > 0 ? (
				<p className="bp-inspect__melt">
					Melted from spare heads so far
					<BarAmount amount={meltedBars} className="lk-bars" />
				</p>
			) : null}
			<span className="rn-stamp">{selected.full ? "Full stack" : "Owned"}</span>
		</aside>
	);
}

export function BackpackSheet({
	empty,
	found,
	meltedBars,
	onSheet,
	owned,
	shown,
	sheet,
}: {
	empty: ReturnType<typeof emptyWords>;
	/** The items the search and filters leave, sorted. */
	found: readonly BackpackItem[];
	meltedBars: number;
	onSheet: (sheet: number) => void;
	/** Every item in the backpack, before the search and filters. */
	owned: number;
	/** The backpack is the page on screen: no info box otherwise. */
	shown: boolean;
	sheet: number;
}) {
	const [selectedId, setSelectedId] = useState<string | null>(null);
	const { hide: hideTip, show: showTip, tip } = useSlotTip();
	const sheets = Math.max(1, Math.ceil(found.length / BACKPACK_CELLS));
	const onPage = Math.min(sheet, sheets - 1);
	const visible = found.slice(
		onPage * BACKPACK_CELLS,
		(onPage + 1) * BACKPACK_CELLS
	);
	const selected = visible.find((item) => item.id === selectedId) ?? visible[0];
	const emptyCells = Math.max(0, BACKPACK_CELLS - visible.length);
	const tipped =
		shown && tip ? visible.find((item) => item.id === tip.id) : undefined;

	return (
		<div className="bp-body">
			<div className="bp-pages">
				<div className="bp-grid">
					{visible.map((item) => (
						<button
							aria-describedby={tip?.id === item.id ? "bp-tip" : undefined}
							aria-label={item.label}
							aria-pressed={item.id === selected?.id}
							className={`bp-cell bp-cell--${item.kind} ${item.id === selected?.id ? "is-on" : ""}`}
							data-full={item.full ? "true" : undefined}
							data-size={item.size}
							data-sound={pickSound(item.id)}
							key={item.id}
							onBlur={hideTip}
							onClick={() => setSelectedId(item.id)}
							onFocus={(event) => {
								// Only for the keyboard: a click focuses too.
								if (event.currentTarget.matches(":focus-visible")) {
									showTip(item.id, event.currentTarget);
								}
							}}
							onPointerEnter={(event) => {
								// A finger has no hover: a tap picks the item instead.
								if (event.pointerType !== "touch") {
									showTip(item.id, event.currentTarget);
								}
							}}
							onPointerLeave={hideTip}
							type="button"
						>
							<Image
								alt=""
								height={96}
								src={item.image}
								unoptimized
								width={96}
							/>
							{item.count && item.count > 1 ? (
								<i aria-hidden="true" className="bp-cell__count">
									{item.count}
								</i>
							) : null}
						</button>
					))}
					{Array.from({ length: emptyCells }).map((_, index) => (
						<span
							aria-hidden="true"
							className="bp-cell is-empty"
							key={`empty-${index}`}
						/>
					))}
				</div>
				{sheets > 1 ? (
					<nav aria-label="Backpack pages" className="bp-pager">
						{Array.from({ length: sheets }, (_, index) => (
							<button
								aria-current={index === onPage ? "page" : undefined}
								className={index === onPage ? "is-on" : ""}
								key={`sheet-${index + 1}`}
								onClick={() => {
									onSheet(index);
									hideTip();
								}}
								type="button"
							>
								{index + 1}
							</button>
						))}
					</nav>
				) : null}
			</div>

			<Inspect
				empty={empty}
				meltedBars={meltedBars}
				owned={owned}
				selected={selected}
			/>

			{tip && tipped
				? createPortal(
						<div
							className={`bp-tip bp-tip--${tipped.kind}`}
							data-size={tipped.size}
							id="bp-tip"
							key={tipped.id}
							role="tooltip"
							style={tipStyle(tip)}
						>
							<b>{tipped.label}</b>
							<span>{tipped.quality}</span>
							{tipped.detail ? <p>{tipped.detail}</p> : null}
						</div>,
						document.body
					)
				: null}
		</div>
	);
}
