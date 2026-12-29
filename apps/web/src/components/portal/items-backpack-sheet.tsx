"use client";

// The backpack's pages, as TF2 draws them: ten slots across, five down, the
// page buttons under them, the card of the picked item beside them, and the
// item's info box while a slot is pointed at. items-view.tsx owns the search,
// sort and filters and hands over the items they leave.

import { robotHeadStillUrl } from "@renown/game-data";
import Image from "next/image";
import Link from "next/link";
import { type CSSProperties, useEffect, useState } from "react";
import { createPortal } from "react-dom";

import { TokenFire } from "../fx/token-fire-layer";
import { NewMark } from "../shell/new-mark";
import { useMarks } from "../shell/new-marks";
import { newMarkProps } from "../shell/new-marks-touch";
import { BarAmount } from "../tf-backpack-art";
import { PACK_COLS, PACK_ROWS, packColumns, packRoom } from "./backpack-fit";
import {
	type BackpackItem,
	type emptyWords,
	pickSound,
} from "./items-backpack";
import { spellArt, tokenArt } from "./shared";
import { tipStyle, useSlotTip } from "./slot-tip";

import "../../styles/tf2-backpack.css";

/** When the backpack fills the window (styles/tf2-backpack.css). */
const FILLS = "(min-width: 1101px) and (min-height: 620px)";

/** Columns on a page: TF2's ten, more on a very wide window that the
 * backpack fills (backpack-fit.ts). Measured on the column of pages, which
 * keeps its size when the page buttons come and go (packRoom). Null until it
 * is measured: the stylesheet picks the same number for the first paint, so
 * no slot moves (styles/tf2-backpack-window.css). */
function usePackColumns(pages: HTMLElement | null): number | null {
	const [cols, setCols] = useState<number | null>(null);
	useEffect(() => {
		const fills = window.matchMedia(FILLS);
		function read() {
			const room = packRoom(pages, fills.matches);
			setCols((shown) =>
				room.fills && room.width > 0 && room.height > 0
					? packColumns(room, shown ?? 0)
					: null
			);
		}
		read();
		const watch = pages ? new ResizeObserver(read) : null;
		if (pages) {
			watch?.observe(pages);
		}
		fills.addEventListener("change", read);
		return () => {
			watch?.disconnect();
			fills.removeEventListener("change", read);
		};
	}, [pages]);
	return cols;
}

/** What fills an empty backpack, each in a slot of its own: a Sentry Buster's
 * head, a Fireball, a Heavy token. Heads bank when the run ends with the merc
 * still in it (plugin heads_sack.inc), so the card says so. */
const WAYS_IN: readonly {
	art: string;
	how: string;
	id: string;
	label: string;
}[] = [
	{
		art: robotHeadStillUrl("sentry_buster"),
		how: "Grab them off robots. They come home when the run ends, or when you leave it.",
		id: "heads",
		label: "Robot heads",
	},
	{
		art: spellArt("fireball"),
		how: "Contracts pay them.",
		id: "spells",
		label: "Spells",
	},
	{
		art: tokenArt("class:commando:heavy"),
		how: "Contracts pay class and weapon tokens.",
		id: "tokens",
		label: "Tokens",
	},
];

function WaysIn() {
	return (
		<ul className="bp-how" data-testid="backpack-ways-in">
			{WAYS_IN.map((way) => (
				<li className={`bp-how__way bp-cell--${way.id}`} key={way.id}>
					<span aria-hidden="true" className="bp-how__slot">
						<Image alt="" height={64} src={way.art} unoptimized width={64} />
					</span>
					<b>{way.label}</b>
					<small>{way.how}</small>
				</li>
			))}
		</ul>
	);
}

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
				{empty.how ? <WaysIn /> : null}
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
				{/* A token burns here as in the Collector's Book. Only the picked one:
				    a fire in every slot would be 50 canvases. */}
				{selected.kind === "tokens" ? (
					<TokenFire key={selected.id} tier={selected.id.split(":")[1]} />
				) : null}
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
	const [pages, setPages] = useState<HTMLDivElement | null>(null);
	const measured = usePackColumns(pages);
	const cols = measured ?? PACK_COLS;
	/** One page of the backpack, as TF2 draws it: five rows of slots. */
	const cells = cols * PACK_ROWS;
	const sheets = Math.max(1, Math.ceil(found.length / cells));
	const onPage = Math.min(sheet, sheets - 1);
	const visible = found.slice(onPage * cells, (onPage + 1) * cells);
	const selected = visible.find((item) => item.id === selectedId) ?? visible[0];
	const emptyCells = Math.max(0, cells - visible.length);
	const tipped =
		shown && tip ? visible.find((item) => item.id === tip.id) : undefined;
	// New items wear the game's "!", and so does the page they are on.
	const { fresh } = useMarks();
	const freshPages = new Set(
		found.flatMap((item, index) =>
			fresh.has(item.id) ? [Math.floor(index / cells)] : []
		)
	);

	return (
		<div className="bp-body">
			<div className="bp-pages" ref={setPages}>
				<div
					className="bp-grid"
					style={
						(measured
							? { "--bp-cols": measured, "--bp-slot": "0px" }
							: undefined) as CSSProperties | undefined
					}
				>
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
							{...newMarkProps(fresh.has(item.id), item.id)}
						>
							{fresh.has(item.id) ? <NewMark thing /> : null}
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
					{/* Keyed by its place on the page: a slot that stays empty stays
					    put as the items arrive. */}
					{Array.from({ length: emptyCells }).map((_, index) => (
						<span
							aria-hidden="true"
							className="bp-cell is-empty"
							key={`empty-${visible.length + index}`}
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
								{index !== onPage && freshPages.has(index) ? (
									<NewMark className="rn-new--section" />
								) : null}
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
