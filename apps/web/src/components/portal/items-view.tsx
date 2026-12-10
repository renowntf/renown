"use client";

// Items: the backpack and the Collector's Book. The backpack is a grid of
// cells like TF2's own: a slot holds only the item, and pointing at it opens
// the item's info box. The card on the right keeps the item you picked. The
// book shows every item there is, with the ones you still miss. Robot heads
// are backpack items like any other (items-backpack.ts).

import type { PortalSnapshot, TradeTokens } from "@renown/game-data";
import { SPELLS, seasonLabelParts } from "@renown/game-data";
import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

import { useEnlistment } from "../enlistment";
import { SteamGate } from "../link-steam-panel";
import type { SoundId } from "../sound";
import { useRobotHeads } from "../use-robot-heads";
import { useRobotLog } from "../use-robot-log";
import { type TradeBoardState, tradingOpen } from "../use-trades";
import { GIFTS_HASH, GiftsPage } from "./birthday-view";
import { buildCollectorBook, CollectorBook } from "./collector-book";
import {
	type BackpackItem,
	emptyWords,
	headItems,
	type ItemFilter,
} from "./items-backpack";
import { type ItemsPage, itemsPages, shownItemsPage } from "./items-pages";
import { MetalBars } from "./locker-view-metal";
import { AuthStrip, spellArt, tokenArt } from "./shared";
import { tipStyle, useSlotTip } from "./slot-tip";
import type { DeskYou } from "./trade-desk";
import { TRADE_HASH, TradingPost } from "./trading";

export type TokenInventory = Record<string, number>;

/** The address of the book inside Items: /items#book. */
const BOOK_HASH = "#book";
/** The backpack with only the robot heads: /items#heads. */
const HEADS_HASH = "#heads";

const FILTERS: readonly { id: ItemFilter; label: string }[] = [
	{ id: "all", label: "All items" },
	{ id: "badges", label: "Badges" },
	{ id: "spells", label: "Spells" },
	{ id: "tokens", label: "Tokens" },
	{ id: "heads", label: "Heads" },
];

/** One page of the backpack, as TF2 draws it: ten slots across, five down. */
const BACKPACK_CELLS = 50;

type BackpackSort = "type" | "name" | "count";

const SORTS: readonly { id: BackpackSort; label: string }[] = [
	{ id: "type", label: "Sort by type" },
	{ id: "name", label: "Sort by name" },
	{ id: "count", label: "Sort by stack size" },
];

function sortItems(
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

const PAGE_HASHES: Readonly<Record<ItemsPage, string>> = {
	backpack: "",
	book: BOOK_HASH,
	gifts: GIFTS_HASH,
	trade: TRADE_HASH,
};

const AUTH_WORDS: Readonly<Record<ItemsPage, string>> = {
	backpack: "open your backpack",
	book: "fill your Collector's Book",
	gifts: "put your birthday on file",
	trade: "trade with other mercs",
};

export function ItemsView({
	authenticated,
	inventory,
	onPageChange,
	onTradeTokens,
	snapshot,
	trades,
	you,
}: {
	authenticated: boolean;
	inventory: TokenInventory;
	/** Tells the portal which page of Items is on screen. */
	onPageChange?: (page: ItemsPage) => void;
	onTradeTokens: (tokens: TradeTokens) => void;
	snapshot: PortalSnapshot;
	trades: TradeBoardState;
	you: DeskYou;
}) {
	const [filter, setFilter] = useState<ItemFilter>("all");
	const [query, setQuery] = useState("");
	const [sort, setSort] = useState<BackpackSort>("type");
	const [sheet, setSheet] = useState(0);
	const [selectedId, setSelectedId] = useState<string | null>(null);
	const { hide: hideTip, show: showTip, tip } = useSlotTip();
	const [asked, setPage] = useState<ItemsPage>("backpack");
	const pages = itemsPages({ trading: tradingOpen(trades) });
	const page = shownItemsPage(asked, pages);
	// A link to /items#book opens the book, /items#trade the trading post
	// (while trading is open, items-pages.ts).
	useEffect(() => {
		function fromHash() {
			if (window.location.hash === BOOK_HASH) {
				setPage("book");
			} else if (window.location.hash === TRADE_HASH) {
				setPage("trade");
			} else if (window.location.hash === GIFTS_HASH) {
				setPage("gifts");
			} else if (window.location.hash === HEADS_HASH) {
				setPage("backpack");
				setFilter("heads");
			}
		}
		fromHash();
		window.addEventListener("hashchange", fromHash);
		return () => window.removeEventListener("hashchange", fromHash);
	}, []);
	useEffect(() => {
		onPageChange?.(page);
	}, [page, onPageChange]);
	// On a phone the filters scroll sideways: keep the chosen one in sight,
	// as when /items#heads opens on Heads.
	const picksRef = useRef<HTMLDivElement>(null);
	// biome-ignore lint/correctness/useExhaustiveDependencies: filter is the signal that the chosen chip moved
	useEffect(() => {
		picksRef.current
			?.querySelector('[aria-selected="true"]')
			?.scrollIntoView({ block: "nearest", inline: "nearest" });
	}, [filter]);
	function openPage(next: ItemsPage) {
		setPage(next);
		hideTip();
		window.history.replaceState(
			null,
			"",
			`${window.location.pathname}${window.location.search}${PAGE_HASHES[next]}`
		);
	}
	const openOffers =
		(trades.board?.invites.length ?? 0) +
		(trades.board?.offers.filter(
			(offer) => offer.incoming && offer.status === "open"
		).length ?? 0);
	const robotLog = useRobotLog(authenticated);
	const heads = useRobotHeads(authenticated);
	// The backpack lives on the Steam account: without it the panel stands in
	// place of the whole backpack and its count.
	const steam = heads.status === "steam" ? heads.feature : null;
	// The day you enlisted starts your Years of service.
	const enlistment = useEnlistment(null, authenticated);
	const book = buildCollectorBook(
		snapshot,
		inventory,
		authenticated,
		robotLog,
		enlistment.me?.enlistedAt ?? null
	);
	const items: readonly BackpackItem[] = [
		...snapshot.profile.badges.map((badge, index) => ({
			detail: "",
			id: `badge-${badge}`,
			image: `/assets/tf2/casual-tier${Math.min(8, index + 2)}.png`,
			kind: "badges" as const,
			label: badge,
			quality: "Badge",
		})),
		...snapshot.profile.spellTokens.flatMap((spellId) => {
			const spell = SPELLS.find((entry) => entry.id === spellId);
			return spell
				? [
						{
							detail: spell.effect,
							id: `spell-${spell.id}`,
							image: spellArt(spell.id),
							kind: "spells" as const,
							label: spell.label,
							quality: "Spell token",
						},
					]
				: [];
		}),
		...snapshot.profile.ownedSpellItems.flatMap((itemId) => {
			const item = snapshot.spellShop.find((entry) => entry.id === itemId);
			return item
				? [
						{
							detail: item.description,
							id: `weapon-spell-${item.id}`,
							image: spellArt(item.spellId),
							kind: "spells" as const,
							label: item.label,
							quality: "Weapon spell",
						},
					]
				: [];
		}),
		...Object.entries(inventory).flatMap(([key, count]) => {
			if (count <= 0) {
				return [];
			}
			const identity = key.split(":").at(-1) ?? "class";
			const tier = key.split(":")[1] ?? "freelance";
			return [
				{
					count,
					detail: `You have ${count}.`,
					id: `token-${key}`,
					image: tokenArt(key),
					kind: "tokens" as const,
					label: `${identity.replaceAll("-", " ")} token`,
					quality: tier,
				},
			];
		}),
		...headItems(heads.status === "ready" ? heads.backpack : null),
	];
	const search = query.trim().toLowerCase();
	const found = sortItems(
		items.filter(
			(item) =>
				(filter === "all" || item.kind === filter) &&
				(!search ||
					item.label.toLowerCase().includes(search) ||
					item.detail.toLowerCase().includes(search))
		),
		sort
	);
	const sheets = Math.max(1, Math.ceil(found.length / BACKPACK_CELLS));
	const onSheet = Math.min(sheet, sheets - 1);
	const visible = found.slice(
		onSheet * BACKPACK_CELLS,
		(onSheet + 1) * BACKPACK_CELLS
	);
	const selected = visible.find((item) => item.id === selectedId) ?? visible[0];
	const emptyCells = Math.max(0, BACKPACK_CELLS - visible.length);
	const empty = emptyWords(
		filter,
		search.length > 0,
		items.length,
		heads.status === "down"
	);
	const meltedScrap = heads.status === "ready" ? heads.backpack.meltedScrap : 0;
	const tipped = tip ? visible.find((item) => item.id === tip.id) : undefined;

	return (
		<div className="rn-view">
			{authenticated ? null : <AuthStrip what={AUTH_WORDS[page]} />}

			<div aria-label="Items" className="it-switch" role="tablist">
				<button
					aria-selected={page === "backpack"}
					className={page === "backpack" ? "is-on" : ""}
					onClick={() => openPage("backpack")}
					role="tab"
					type="button"
				>
					Backpack
					{steam ? null : <i>{items.length}</i>}
				</button>
				<button
					aria-selected={page === "book"}
					className={page === "book" ? "is-on" : ""}
					data-sound="item-paper"
					onClick={() => openPage("book")}
					role="tab"
					type="button"
				>
					Collector's Book
					<i>
						{book.collected}/{book.total}
					</i>
				</button>
				{pages.includes("trade") ? (
					<button
						aria-selected={page === "trade"}
						className={page === "trade" ? "is-on" : ""}
						data-testid="items-trade"
						onClick={() => openPage("trade")}
						role="tab"
						type="button"
					>
						Trading
						{openOffers > 0 ? <i className="is-new">{openOffers}</i> : null}
					</button>
				) : null}
				<button
					aria-selected={page === "gifts"}
					className={page === "gifts" ? "is-on" : ""}
					data-sound="item-paper"
					data-testid="items-gifts"
					onClick={() => openPage("gifts")}
					role="tab"
					type="button"
				>
					Gifts
				</button>
			</div>

			{page === "gifts" ? (
				<GiftsPage
					authenticated={authenticated}
					name={you.name || snapshot.profile.displayName}
				/>
			) : null}

			{page === "book" ? (
				<CollectorBook
					authenticated={authenticated}
					book={book}
					owner={snapshot.profile.displayName}
					seasonName={seasonLabelParts(snapshot.season).season}
				/>
			) : null}

			{page === "trade" ? (
				<TradingPost
					authenticated={authenticated}
					onTokens={onTradeTokens}
					snapshot={snapshot}
					trades={trades}
					you={you}
				/>
			) : null}

			<section
				aria-label="Backpack"
				className="bp bp--pack"
				data-testid="inventory-shell"
				hidden={page !== "backpack"}
			>
				<SteamGate feature={steam}>
					<div className="bp-bar">
						<h2 className="bp-title">Backpack</h2>
						<div className="bp-tools">
							<input
								aria-label="Search your items"
								autoComplete="off"
								className="rn-input"
								id="inventory-search"
								name="inventory-search"
								onChange={(event) => {
									setQuery(event.target.value);
									setSheet(0);
								}}
								placeholder="Search items"
								type="search"
								value={query}
							/>
							<select
								aria-label="Sort the backpack"
								className="bp-sort"
								onChange={(event) => {
									setSort(event.target.value as BackpackSort);
									setSheet(0);
								}}
								value={sort}
							>
								{SORTS.map((option) => (
									<option key={option.id} value={option.id}>
										{option.label}
									</option>
								))}
							</select>
						</div>
						<div
							aria-label="Item filters"
							className="rn-picks bp-filters"
							ref={picksRef}
							role="tablist"
						>
							{FILTERS.map((entry) => (
								<button
									aria-selected={entry.id === filter}
									className={entry.id === filter ? "is-on" : ""}
									key={entry.id}
									onClick={() => {
										setFilter(entry.id);
										setSheet(0);
									}}
									role="tab"
									type="button"
								>
									{entry.label}
								</button>
							))}
						</div>
					</div>

					{heads.status === "down" &&
					(filter === "all" || filter === "heads") ? (
						<p className="bp-note" role="status">
							Your robot heads could not be read just now. They are safe; try
							again in a minute.
						</p>
					) : null}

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
											aria-current={index === onSheet ? "page" : undefined}
											className={index === onSheet ? "is-on" : ""}
											key={`sheet-${index + 1}`}
											onClick={() => {
												setSheet(index);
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

						<aside aria-label="Item details" className="bp-inspect">
							{selected ? (
								<>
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
									{selected.kind === "heads" && meltedScrap > 0 ? (
										<p className="bp-inspect__melt">
											Melted from spare heads so far
											<MetalBars scrap={meltedScrap} />
										</p>
									) : null}
									<span className="rn-stamp">
										{selected.full ? "Full stack" : "Owned"}
									</span>
								</>
							) : (
								<>
									<h2>{empty.title}</h2>
									{empty.hint ? <p>{empty.hint}</p> : null}
									{items.length === 0 ? (
										<Link
											className="rn-btn rn-btn--sm bp-inspect__go"
											href="/contracts"
										>
											See the contracts
										</Link>
									) : null}
								</>
							)}
						</aside>
					</div>
				</SteamGate>
			</section>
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
