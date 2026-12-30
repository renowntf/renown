"use client";

// Items: the backpack and the Collector's Book. The backpack is a grid of
// cells like TF2's own: a slot holds only the item, and pointing at it opens
// the item's info box. The card on the right keeps the item you picked. The
// book shows every item there is, with the ones you still miss. Robot heads
// are backpack items like any other (items-backpack.ts).

import type { PortalSnapshot, TradeTokens } from "@renown/game-data";
import { SPELLS, seasonLabelParts } from "@renown/game-data";
import { useBackState } from "@renown/ui/hooks/use-back";
import { useEffect, useRef } from "react";

import { findsWords } from "@/lib/find-words";
import { useSession } from "@/lib/use-session";

import { useEnlistment } from "../enlistment";
import { SteamGate } from "../link-steam-panel";
import { NewMark } from "../shell/new-mark";
import {
	BOOK_SCOPES,
	marked,
	markSeen,
	scopesNew,
	useMarks,
} from "../shell/new-marks";
import { SessionCheckPage, sessionCheckFailed } from "../shell/session-check";
import { reloadMyCosmetics } from "../cosmetics/my-cosmetics";
import { waitingTrades } from "../trade-state";
import { useRobotHeads } from "../use-robot-heads";
import { useRobotLog } from "../use-robot-log";
import { type TradeBoardState, tradingOpen } from "../use-trades";
import { GIFTS_HASH, GiftsPage } from "./birthday-view";
import { buildCollectorBook, CollectorBook } from "./collector-book";
import { dropHeadsHash, HEADS_HASH, putItemsHash } from "./items-address";
import {
	type BackpackItem,
	emptyWords,
	headItems,
	type ItemFilter,
	tokenItems,
} from "./items-backpack";
import {
	BackpackSheet,
	type BackpackSort,
	SORTS,
	sortItems,
} from "./items-backpack-sheet";
import { usePublishItemsMarks } from "./items-marks";
import { type ItemsPage, itemsPages, shownItemsPage } from "./items-pages";
import { AuthStrip, spellArt } from "./shared";
import { type DropdownOption, TfDropdown } from "./tf-dropdown";
import { TokenClaim } from "./token-claim";
import type { DeskYou } from "./trade-desk";
import { TRADE_HASH, TradingPost } from "./trading";
import { useOffersTaken } from "./trading-hooks";

import "../../styles/trade.css";
import "../../styles/tf2-backpack.css";
import "../../styles/tf2-backpack-window.css";

export type TokenInventory = Record<string, number>;

/** The address of the book inside Items: /items#book. */
const SORT_OPTIONS: DropdownOption<BackpackSort>[] = SORTS.map((option) => ({
	label: option.label,
	value: option.id,
}));

const BOOK_HASH = "#book";

const FILTERS: readonly { id: ItemFilter; label: string; short?: string }[] = [
	{ id: "all", label: "All items", short: "All" },
	{ id: "badges", label: "Badges" },
	{ id: "spells", label: "Spells" },
	{ id: "tokens", label: "Tokens" },
	{ id: "heads", label: "Heads" },
];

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
	const [filter, setFilter] = useBackState<ItemFilter>("items:filter", "all");
	const [query, setQuery] = useBackState("items:query", "");
	const [sort, setSort] = useBackState<BackpackSort>("items:sort", "type");
	const [sheet, setSheet] = useBackState("items:sheet", 0);
	const [asked, setPage] = useBackState<ItemsPage>("items:page", "backpack");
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
	// A page that came since the player's first visit, and a crate or a cake
	// that waits, wear the gold dot (shell/new-marks.ts). The page on show is seen.
	const marks = useMarks();
	useEffect(() => {
		markSeen(`items:${page}`);
	}, [page]);
	// Keep the chosen filter in sight, as when /items#heads opens on Heads.
	const picksRef = useRef<HTMLDivElement>(null);
	// biome-ignore lint/correctness/useExhaustiveDependencies: filter is the signal that the chosen chip moved
	useEffect(() => {
		picksRef.current
			?.querySelector('[aria-selected="true"]')
			?.scrollIntoView({ block: "nearest", inline: "nearest" });
	}, [filter]);
	function openPage(next: ItemsPage) {
		setPage(next);
		putItemsHash(PAGE_HASHES[next]);
	}
	const openOffers = waitingTrades(trades.board);
	const robotLog = useRobotLog(authenticated);
	const heads = useRobotHeads(authenticated);
	/** A swap is made, here or by the other merc: read the backpack again. */
	function onTraded() {
		reloadMyCosmetics();
		heads.retry();
	}
	useOffersTaken(trades.board, onTraded);
	// The same session atom the masthead reads its failed check from.
	const session = useSession();
	// Until the sign-in check ends the bar is drawn whole, so the grid below it
	// keeps its place. tf2-backpack.css shows it to a merc who was signed in
	// here last, and hides the tools from everyone else.
	const checking = !authenticated && session.isPending;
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
		...tokenItems(inventory, snapshot.tokenTiers),
		...headItems(heads.status === "ready" ? heads.backpack : null),
	];
	usePublishItemsMarks({
		book,
		heads:
			authenticated && heads.status === "ready"
				? headItems(heads.backpack)
				: null,
		medals:
			authenticated &&
			Boolean(snapshot.profile.serviceSince || enlistment.status === "ready"),
		robots: authenticated && robotLog !== null,
	});
	const freshItems = items.filter((item) => marks.fresh.has(item.id));
	const kindNew = (kind: ItemFilter) =>
		freshItems.some((item) => kind === "all" || item.kind === kind);
	// No badges, no Badges chip: a chip that only ever shows an empty page.
	const hasBadges = snapshot.profile.badges.length > 0;
	const shown = filter === "badges" && !hasBadges ? "all" : filter;
	const found = sortItems(
		items.filter(
			(item) =>
				(shown === "all" || item.kind === shown) &&
				findsWords(query, [item.label, item.detail])
		),
		sort
	);
	const empty = emptyWords(
		shown,
		query.trim() !== "",
		items.length,
		heads.status === "down" || heads.status === "ready"
			? heads.status
			: "loading",
		authenticated
	);
	const meltedBars = heads.status === "ready" ? heads.backpack.meltedBars : 0;

	// The sign-in check failed: show only that and Retry, not the signed-out
	// view (the merc may well be signed in).
	if (!authenticated && sessionCheckFailed(session)) {
		return (
			<div className="rn-view">
				<SessionCheckPage label="Items" onRetry={() => session.refetch()} />
			</div>
		);
	}

	return (
		<div className="rn-view">
			{authenticated ? null : <AuthStrip what={AUTH_WORDS[page]} />}

			<div
				aria-label="Items"
				className="it-switch"
				data-guest={authenticated ? undefined : ""}
				role="tablist"
			>
				<button
					aria-selected={page === "backpack"}
					className={page === "backpack" ? "is-on" : ""}
					onClick={() => openPage("backpack")}
					role="tab"
					type="button"
				>
					Backpack
					{steam || (authenticated && heads.status === "loading") ? null : (
						<i>{items.length}</i>
					)}
					{freshItems.length > 0 ? (
						<NewMark className="rn-new--section" />
					) : null}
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
					{scopesNew(marks, BOOK_SCOPES) ? (
						<NewMark className="rn-new--section" />
					) : page !== "book" && marked(marks, "items:book") ? (
						<NewMark />
					) : null}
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
						{openOffers === 0 &&
						page !== "trade" &&
						marked(marks, "items:trade") ? (
							<NewMark />
						) : null}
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
					{page !== "gifts" && marked(marks, "items:gifts", "gifts") ? (
						<NewMark />
					) : null}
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
					onTraded={onTraded}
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
					<div className="bp-bar" data-checking={checking || undefined}>
						<h2 className="bp-title">Backpack</h2>
						{/* Signed out there is nothing to search, sort or filter. */}
						{authenticated || checking ? (
							<>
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
									<TfDropdown
										className="bp-sort"
										hideLabel
										label="Sort the backpack"
										onChange={(next) => {
											setSort(next);
											setSheet(0);
										}}
										options={SORT_OPTIONS}
										size="sm"
										value={sort}
									/>
								</div>
								<div
									aria-label="Item filters"
									className="rn-picks bp-filters"
									ref={picksRef}
									role="tablist"
								>
									{FILTERS.filter(
										(entry) => entry.id !== "badges" || hasBadges
									).map((entry) => (
										<button
											aria-selected={entry.id === shown}
											className={entry.id === shown ? "is-on" : ""}
											key={entry.id}
											onClick={() => {
												setFilter(entry.id);
												setSheet(0);
												dropHeadsHash();
											}}
											role="tab"
											type="button"
										>
											{entry.short ? (
												<>
													<span className="bp-filters__long">
														{entry.label}
													</span>
													<span className="bp-filters__short">
														{entry.short}
													</span>
												</>
											) : (
												entry.label
											)}
											{entry.id !== "all" && kindNew(entry.id) ? (
												<NewMark className="rn-new--section" />
											) : null}
										</button>
									))}
								</div>
							</>
						) : null}
					</div>

					{heads.status === "down" && (shown === "all" || shown === "heads") ? (
						<p className="bp-note" role="alert">
							Renown did not answer when reading your robot heads. They are
							safe; retry in a moment.{" "}
							<button
								className="rn-btn rn-btn--sm"
								onClick={heads.retry}
								type="button"
							>
								Retry
							</button>
						</p>
					) : null}

					<TokenClaim
						authenticated={authenticated}
						onClaimed={(tokens) => {
							onTradeTokens(tokens);
							setFilter("tokens");
							setQuery("");
							setSheet(0);
							dropHeadsHash();
						}}
					/>

					<BackpackSheet
						empty={empty}
						found={found}
						meltedBars={meltedBars}
						onSheet={setSheet}
						owned={items.length}
						sheet={sheet}
						shown={page === "backpack"}
					/>
				</SteamGate>
			</section>
		</div>
	);
}
