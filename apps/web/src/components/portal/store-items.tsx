"use client";

// The Mann Co. Store's item shelves, laid out as TF2's Items tab: the class
// icons, the Item Type and Sort By drop-downs, then a black panel of tiles
// with the pager under it. Cosmetics, Weapons and Card are this shelf with
// their own item types; Taunts is the same shelf with one type.

import Image from "next/image";
import { type CSSProperties, useEffect, useMemo, useState } from "react";

import { sentenceCase } from "@/lib/sentence-case";

import { NewMark } from "../shell/new-mark";
import { useMarks } from "../shell/new-marks";
import { SkelLines } from "../skeleton-bars";
import { ITEM_TIP_ROOM, StoreGoodTip } from "./item-tip";
import { HAT_CLASSES, type HatFilter } from "./locker-view-items";
import { storeThing } from "./new-things";
import { CLASS_ICON_URLS } from "./shared";
import { useSlotTip } from "./slot-tip";
import {
	artZoom,
	type ShelfFit,
	type ShelfRoom,
	shelfFit,
} from "./store-fit";
import {
	fitsGoodClass,
	type GoodType,
	ownsGood,
	pageOfGoods,
	STORE_SORTS,
	type StoreGood,
	type StoreSort,
	sortGoods,
} from "./store-goods";
import { StoreTile } from "./store-tile";
import { type DropdownOption, TfDropdown } from "./tf-dropdown";

/** The Item Type choice for every type at once. */
const ALL_TYPES = "all";
/** The shelf on its way: rows of tiles (skeleton-bars.tsx). */
const SHELF_WAIT = ["100%", "100%", "62%"] as const;
const SORT_OPTIONS: DropdownOption<StoreSort>[] = STORE_SORTS.map((entry) => ({
	label: entry.label,
	value: entry.id,
}));

export interface GoodTypeOption {
	id: GoodType;
	label: string;
}

/** The window sizes styles/views/mann-co-frame.css lays the shelf out by. */
const PHONE = "(max-width: 560px)";
const TABLET = "(max-width: 900px)";
const FILLS = "(min-width: 901px) and (min-height: 620px)";

/** Tiles a page: as many as the panel holds across and down on a desktop,
 * a fixed page on a tablet or a phone; and how large each tile draws its item. */
function useShelfFit(
	grid: HTMLElement | null
): ShelfFit & { zoom: number | null } {
	const [fit, setFit] = useState<ShelfFit & { zoom: number | null }>({
		cols: 5,
		rows: 3,
		zoom: null,
	});
	useEffect(() => {
		const phone = window.matchMedia(PHONE);
		const tablet = window.matchMedia(TABLET);
		const fills = window.matchMedia(FILLS);
		function screen(): ShelfRoom["screen"] {
			if (phone.matches) {
				return "phone";
			}
			return tablet.matches ? "tablet" : "desktop";
		}
		function read() {
			const room: ShelfRoom = {
				fills: fills.matches,
				height: grid?.clientHeight ?? 0,
				screen: screen(),
				width: grid?.clientWidth ?? 0,
			};
			const { cols, rows } = shelfFit(room);
			const zoom = artZoom(room, { cols, rows });
			setFit((was) =>
				was.cols === cols && was.rows === rows && was.zoom === zoom
					? was
					: { cols, rows, zoom }
			);
		}
		read();
		const watch = grid ? new ResizeObserver(read) : null;
		if (grid) {
			watch?.observe(grid);
		}
		for (const query of [phone, tablet, fills]) {
			query.addEventListener("change", read);
		}
		return () => {
			watch?.disconnect();
			for (const query of [phone, tablet, fills]) {
				query.removeEventListener("change", read);
			}
		};
	}, [grid]);
	return fit;
}

export function StoreItems({
	cartIds,
	classed: classy,
	goods,
	onOpen,
	onType,
	owned,
	state,
	type,
	types,
	what,
}: {
	cartIds: readonly string[];
	/** This tab sells things for one class: its class icons stand while the
	 * Catalog loads, so the filters do not move when it answers. */
	classed: boolean;
	/** Every good of this tab, before the filters. */
	goods: readonly StoreGood[];
	onOpen: (good: StoreGood) => void;
	onType: (type: GoodType | null) => void;
	owned: ReadonlySet<string>;
	/** Where the Catalog's answer stands. */
	state: "ready" | "loading" | "down";
	/** The open item type, or null for every type. */
	type: GoodType | null;
	/** The Item Type choices; none for a tab of one type. */
	types: readonly GoodTypeOption[] | null;
	/** What the tiles are, for the empty line: "items", "taunts". */
	what: string;
}) {
	const [classId, setClassId] = useState<HatFilter>("all");
	const [sort, setSort] = useState<StoreSort>("new");
	const [page, setPage] = useState(0);
	const [grid, setGrid] = useState<HTMLUListElement | null>(null);
	const fit = useShelfFit(grid);
	// TF2's info box over the tile the mouse rests on (item-tip.tsx).
	const tips = useSlotTip(ITEM_TIP_ROOM);
	const size = fit.cols * fit.rows;

	const shown = useMemo(
		() =>
			sortGoods(
				goods.filter(
					(good) =>
						(type === null || good.type === type) &&
						fitsGoodClass(good, classId)
				),
				sort,
				owned
			),
		[classId, goods, owned, sort, type]
	);
	const view = pageOfGoods(shown, page, size);
	// Goods new on the shelves wear the game's "!", and so does the way to
	// the pages they are on (shell/new-marks.ts).
	const { fresh } = useMarks();
	const freshAt = shown.flatMap((good, index) =>
		fresh.has(storeThing(good.id))
			? [Math.floor(index / Math.max(1, size))]
			: []
	);
	// The class icons stand only on a tab that sells something for one class.
	const classed =
		state === "loading"
			? classy
			: goods.some((good) => good.classes.length > 0);
	const forSale = shown.filter((good) => !ownsGood(good, owned)).length;
	const countWords =
		forSale === shown.length
			? `${shown.length} for sale`
			: `${forSale} for sale, ${shown.length - forSale} owned`;

	function pickClass(next: HatFilter) {
		setClassId(next);
		setPage(0);
	}

	return (
		<div className="mc-items">
			<div className="mc-filters">
				{classed ? (
					<div className="mc-field mc-field--classes">
						<span className="mc-field__label" id="mc-classes-label">
							Classes:
						</span>
						{/* biome-ignore lint/a11y/useSemanticElements: a fieldset cannot be a flex row of icons */}
						<div
							aria-labelledby="mc-classes-label"
							className="mc-classes"
							role="group"
						>
							<button
								aria-label="All classes"
								aria-pressed={classId === "all"}
								className="mc-class mc-class--all"
								onClick={() => pickClass("all")}
								title="All classes"
								type="button"
							>
								<svg aria-hidden="true" viewBox="0 0 32 32">
									<circle cx="16" cy="16" r="10" />
									<circle className="mc-class__dot" cx="16" cy="16" r="2.6" />
								</svg>
							</button>
							{HAT_CLASSES.map((entry) => (
								<button
									aria-label={sentenceCase(entry)}
									aria-pressed={classId === entry}
									className="mc-class"
									data-sound={`class-${entry}`}
									key={entry}
									onClick={() => pickClass(entry)}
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
					</div>
				) : null}

				{types ? (
					<div className="mc-field">
						<span className="mc-field__label" id="mc-type-label">
							Item type:
						</span>
						<TfDropdown
							className="mc-drop"
							label="Item type"
							labelId="mc-type-label"
							onChange={(next) => {
								onType(next === ALL_TYPES ? null : next);
								setPage(0);
							}}
							options={[
								{ label: "All items", value: ALL_TYPES },
								...types.map((entry) => ({
									label: entry.label,
									value: entry.id,
								})),
							]}
							size="sm"
							value={type ?? ALL_TYPES}
						/>
					</div>
				) : null}

				<div className="mc-field">
					<span className="mc-field__label" id="mc-sort-label">
						Sort by:
					</span>
					<TfDropdown
						className="mc-drop"
						label="Sort by"
						labelId="mc-sort-label"
						onChange={(next) => {
							setSort(next);
							setPage(0);
						}}
						options={SORT_OPTIONS}
						size="sm"
						value={sort}
					/>
				</div>
			</div>

			<div className="mc-panel">
				{state === "loading" ? (
					<SkelLines
						className="mc-wait"
						height={64}
						label="Opening the Mann Co. Catalog"
						widths={SHELF_WAIT}
					/>
				) : state === "ready" ? null : (
					<p className="mc-empty" role="status">
						The Mann Co. Catalog is not answering right now. Try again in a
						minute.
					</p>
				)}
				{state === "ready" && shown.length === 0 && (
					<p className="mc-empty">
						{classId === "all"
							? `Mann Co. has no ${what} on this shelf right now.`
							: `Mann Co. sells no ${what} for the ${sentenceCase(classId)} on this shelf.`}
					</p>
				)}
				{state === "ready" && shown.length > 0 && (
					<ul
						aria-label={`${sentenceCase(what)} for sale`}
						className="mc-grid"
						ref={setGrid}
						style={
							{
								"--mc-cols": fit.cols,
								"--mc-rows": fit.rows,
								...(fit.zoom === null ? {} : { "--mc-zoom": fit.zoom }),
							} as CSSProperties
						}
					>
						{view.goods.map((good) => (
							<li key={good.id}>
								<StoreTile
									fresh={fresh.has(storeThing(good.id))}
									good={good}
									inCart={cartIds.includes(good.id)}
									onOpen={onOpen}
									owned={ownsGood(good, owned)}
									tips={tips}
								/>
							</li>
						))}
					</ul>
				)}
				{state === "ready" ? (
					<StoreGoodTip
						goods={view.goods}
						owned={(good) => ownsGood(good, owned)}
						tips={tips}
					/>
				) : null}

				<div className="mc-panel__foot">
					<p className="mc-count">{state === "ready" ? countWords : null}</p>
					{view.pages > 1 ? (
						<nav aria-label="Pages" className="mc-pager">
							<button
								aria-label="Previous page"
								disabled={view.page === 0}
								onClick={() => setPage(view.page - 1)}
								type="button"
							>
								<svg aria-hidden="true" viewBox="0 0 12 12">
									<path d="M8 1.5 3.5 6 8 10.5" />
								</svg>
								{freshAt.some((at) => at < view.page) ? (
									<NewMark className="rn-new--section" />
								) : null}
							</button>
							<b aria-live="polite">
								{view.page + 1}/{view.pages}
							</b>
							<button
								aria-label="Next page"
								disabled={view.page >= view.pages - 1}
								onClick={() => setPage(view.page + 1)}
								type="button"
							>
								<svg aria-hidden="true" viewBox="0 0 12 12">
									<path d="M4 1.5 8.5 6 4 10.5" />
								</svg>
								{freshAt.some((at) => at > view.page) ? (
									<NewMark className="rn-new--section" />
								) : null}
							</button>
						</nav>
					) : null}
				</div>
			</div>
		</div>
	);
}
