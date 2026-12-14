"use client";

// The Mann Co. Store, laid out as TF2's own: a row of tabs over one panel,
// with the cart and Checkout in the bar under it.
//   Home       Saxton's front page, with this week's featured item and picks
//              (store-home.tsx)
//   Cosmetics  what goes on your merc, for Australium bars: class icons,
//              Item Type and Sort By over a grid of tiles with pages
//              (store-items.tsx)
//   Taunts     TF2's taunts for Australium bars, on the same grid
//   Weapons    Australium weapons and sheens, on the same grid
//   Card       what goes on your card, on the same grid
//   Spells     weapon spells for Spell Shards earned in play: sold here
//              while the web sells them, else shown with the game's menu
//              while the servers are open (spellShelf, store-spells.tsx)
//   Mann Co.   the Renown Pass and the money shelf (store-offers.tsx)
// A tab stands only while it has something for sale (store-shelves.ts), in
// the Loadout's order of shelves. A tile opens the item's preview; Add to
// cart puts it in the cart, and the cart is paid in Australium bars at
// Checkout (store-cart-dialog.tsx). Everything here is cosmetic.

import type {
	PortalSnapshot,
	SpellShopItem,
	WeaponSlot,
} from "@renown/game-data";
import { premiumColumnOf } from "@renown/game-data";
import Image from "next/image";
import { useContext, useEffect, useMemo, useRef, useState } from "react";

import { useTauntSources } from "../cosmetics/catalog-store";
import { meStateOf, purseWords } from "../cosmetics/me-words";
import { useMyCosmetics } from "../cosmetics/my-cosmetics";
import type { CosmeticItem } from "../cosmetics/types";
import { useCosmeticCatalog } from "../cosmetics/use-cosmetics";
import { Currency3D } from "../currency-3d/currency-3d";
import type { PlayGate } from "../enlistment";
import { ownedSet } from "../lobby/taunts";
import { ServerNow } from "../playlist-data";
import { TickingBalance } from "../purchase/purchase-receipt";
import { NewMark } from "../shell/new-mark";
import { useMarks, usePublishScope } from "../shell/new-marks";
import type { LockerYou } from "./locker-view-state";
import { storeThing } from "./new-things";
import { usePublishOwnedCosmetics } from "./owned-cosmetic-marks";
import { AuthStrip } from "./shared";
import { isKindShelf } from "./shelves";
import { cartGoods, useStoreCart } from "./store-cart";
import { StoreCartDialog } from "./store-cart-dialog";
import {
	cosmeticGoods,
	featuredGoods,
	type GoodType,
	ownsGood,
	type StoreGood,
	storeWeekOf,
	tauntGoods,
} from "./store-goods";
import { StoreHome } from "./store-home";
import { type GoodTypeOption, StoreItems } from "./store-items";
import { StoreOffers } from "./store-offers";
import {
	ITEMS_TABS,
	type ItemsTab,
	isItemsTab,
	itemsTabOf,
	type StorePlace,
	type StoreTab,
	standingTabs,
} from "./store-place";
import { StorePreview } from "./store-preview";
import { StorePrice } from "./store-price";
import {
	cosmeticStock,
	spellShelf,
	storeTabs,
	tauntStock,
} from "./store-shelves";
import { SpellShelf } from "./store-spells";
import { useStorePlace } from "./use-store-place";

const TAB_LABELS: Readonly<Record<StoreTab, string>> = {
	card: "Card",
	cosmetics: "Cosmetics",
	home: "Home",
	"mann-co": "Mann Co.",
	spells: "Spells",
	taunts: "Taunts",
	weapons: "Weapons",
};
/** What a tab of items sells, for its empty line. */
const TAB_GOODS: Readonly<Record<ItemsTab, string>> = {
	card: "card items",
	cosmetics: "cosmetics",
	weapons: "weapon items",
};
const NO_CATALOG: readonly CosmeticItem[] = [];
const NO_OWNED: ReadonlySet<string> = new Set();
const HOME: StorePlace = { tab: "home", type: null };
/** The featured item and Saxton's three picks. */
const FRONT_WINDOW = 4;

/**
 * What the Renown Pass offer lists. The season pass's premium column is a
 * perk only while the season shows it (Renown Plus is not on sale).
 */
export function passPerks(season: PortalSnapshot["season"]): string[] {
	const perks = ["6 extra contract slots", "A new title every month"];
	return premiumColumnOf(season) === "hidden"
		? perks
		: [...perks, "Premium cosmetic track"];
}

export function StoreView({
	authenticated,
	gate,
	onBuySpell,
	ownedSpellItems,
	snapshot,
	spellShards,
	you,
}: {
	authenticated: boolean;
	/** The play gate (R-09): with web buying off, Spells stand only while
	 *  it says open, as the game sells them then. */
	gate: PlayGate;
	onBuySpell: (item: SpellShopItem, slot: WeaponSlot) => void;
	ownedSpellItems: ReadonlySet<string>;
	snapshot: PortalSnapshot;
	spellShards: number;
	you?: LockerYou;
}) {
	// Only what the server lists as on sale. The pass and the money shelf are
	// not drawn at all while nothing can be bought and delivered.
	const pass = snapshot.shopItems.find((item) => item.kind === "subscription");
	const offers = snapshot.shopItems.filter(
		(item) => item.kind !== "subscription"
	);

	const { answer: mine, buy } = useMyCosmetics(authenticated);
	const me = mine.status === "ready" ? mine.data : null;
	const meState = meStateOf(mine);
	const owned = useMemo(() => (me ? ownedSet(me.owned) : NO_OWNED), [me]);

	const catalogAnswer = useCosmeticCatalog();
	const catalog =
		catalogAnswer.status === "ready" ? catalogAnswer.data : NO_CATALOG;
	const tauntSources = useTauntSources();
	const seasonId = snapshot.season.id;
	const goods = useMemo(
		() => [...cosmeticGoods(catalog, seasonId), ...tauntGoods(tauntSources)],
		[catalog, seasonId, tauntSources]
	);

	// What is new on the shelves since the merc last looked wears the game's
	// "!": the good, and the tab it is on (shell/new-marks.ts). Told once the
	// Catalog has answered; the first answer on a device is the baseline.
	usePublishScope(
		"store",
		authenticated && catalogAnswer.status === "ready"
			? goods.map((good) => storeThing(good.id))
			: null
	);
	usePublishOwnedCosmetics(authenticated);
	const { fresh } = useMarks();
	const freshTabs = new Set<string>(
		goods.flatMap((good) =>
			fresh.has(storeThing(good.id))
				? [good.type === "taunts" ? "taunts" : itemsTabOf(good.type)]
				: []
		)
	);

	// Which tabs stand: one rule for the whole store (store-shelves.ts).
	const spells = useMemo(
		() =>
			spellShelf({
				entries: snapshot.spellShop.length,
				gate: { open: gate.open, status: gate.status },
				webBuying: snapshot.webSpellPurchases,
			}),
		[
			gate.open,
			gate.status,
			snapshot.spellShop.length,
			snapshot.webSpellPurchases,
		]
	);
	const money = pass !== undefined || offers.length > 0;
	const shelves = useMemo(
		() =>
			storeTabs({
				cosmetics:
					catalogAnswer.status === "ready"
						? cosmeticStock(catalogAnswer.data)
						: null,
				money,
				spells,
				taunts: tauntStock(tauntSources),
			}),
		[catalogAnswer, money, spells, tauntSources]
	);
	// The Item Type choices of each tab of items: the kinds that have stock.
	const types = useMemo(() => {
		const byTab: Record<ItemsTab, GoodTypeOption[]> = {
			card: [],
			cosmetics: [],
			weapons: [],
		};
		for (const shelf of shelves) {
			if (shelf.id !== "mann-co" && isKindShelf(shelf.id)) {
				byTab[itemsTabOf(shelf.id)].push({ id: shelf.id, label: shelf.label });
			}
		}
		return byTab;
	}, [shelves]);
	const tabs = standingTabs({
		items: ITEMS_TABS.filter((entry) => types[entry].length > 0),
		money,
		spells: spells !== null,
		taunts: shelves.some((shelf) => shelf.id === "taunts"),
	});
	/** Where Start shopping goes: the first tab with a grid of goods. */
	const firstShelf = tabs.find(
		(entry) => isItemsTab(entry) || entry === "taunts"
	);

	// Where you stand: a tab that does not stand opens the front page, and a
	// type the store does not sell opens every item.
	const [place, go] = useStorePlace();
	const tab = tabs.includes(place.tab) ? place.tab : "home";
	const type =
		isItemsTab(tab) && types[tab].some((entry) => entry.id === place.type)
			? place.type
			: null;

	// The open tab stays in view in a row of tabs that scrolls on a phone.
	const tabRow = useRef<HTMLDivElement>(null);
	useEffect(() => {
		const row = tabRow.current;
		const open = row?.querySelector<HTMLElement>(`[data-tab-id="${tab}"]`);
		if (row && open) {
			const left = open.offsetLeft - (row.clientWidth - open.offsetWidth) / 2;
			row.scrollTo({ behavior: "smooth", left: Math.max(0, left) });
		}
	}, [tab]);

	const cart = useStoreCart();
	const inCart = useMemo(
		() => cartGoods(cart.ids, goods, owned),
		[cart.ids, goods, owned]
	);
	const cartIds = useMemo(() => inCart.map((good) => good.id), [inCart]);
	const [cartOpen, setCartOpen] = useState(false);
	const [previewId, setPreviewId] = useState<string | null>(null);
	const preview = previewId
		? (goods.find((good) => good.id === previewId) ?? null)
		: null;

	// This week's front window, the same for everyone until Monday. A page
	// drawn on the server counts from the time it was drawn (ServerNow).
	const serverNow = useContext(ServerNow);
	const [week] = useState(() => storeWeekOf(serverNow ?? Date.now()));
	const featured = useMemo(
		() => featuredGoods(goods, week, FRONT_WINDOW, owned),
		[goods, owned, week]
	);

	const catalogState =
		catalogAnswer.status === "ready" || catalogAnswer.status === "loading"
			? catalogAnswer.status
			: "down";
	const shelfProps = {
		cartIds,
		onOpen: (good: StoreGood) => setPreviewId(good.id),
		owned,
		state: catalogState,
	} as const;
	const shop = firstShelf ? () => go({ tab: firstShelf, type: null }) : null;

	function openCart() {
		setPreviewId(null);
		setCartOpen(true);
	}

	return (
		<div className="rn-view st">
			{authenticated ? null : <AuthStrip what="buy from Mann Co." />}

			<div className="mc" data-tab={tab}>
				<header className="mc-top">
					<div
						aria-label="Mann Co. Store"
						className="mc-tabs"
						ref={tabRow}
						role="tablist"
					>
						{tabs.map((entry) => (
							<button
								aria-controls="st-panel"
								aria-selected={entry === tab}
								className="mc-tab"
								data-sound="tab"
								data-tab-id={entry}
								data-testid={`store-tab-${entry}`}
								key={entry}
								onClick={() => go({ tab: entry, type: null })}
								role="tab"
								type="button"
							>
								{TAB_LABELS[entry]}
								{freshTabs.has(entry) ? (
									<NewMark className="rn-new--section" />
								) : null}
							</button>
						))}
					</div>
					<dl className="mc-wallet">
						<div>
							<dt>Your bars</dt>
							<dd>
								{me ? (
									<StorePrice bars={me.bars} size="lg" />
								) : (
									<span className="mc-wallet__none">
										{purseWords(authenticated, meState)}
									</span>
								)}
							</dd>
						</div>
						{spells && authenticated ? (
							<div>
								<dt>Spell Shards</dt>
								<dd className="mc-wallet__shards">
									<Currency3D kind="shard" />
									<TickingBalance
										currency="shards"
										unit="shards"
										value={spellShards}
									/>
								</dd>
							</div>
						) : null}
					</dl>
				</header>

				<section
					aria-label={TAB_LABELS[tab]}
					className="mc-stage"
					data-section={tab}
					id="st-panel"
					role="tabpanel"
				>
					{tab === "home" ? (
						<StoreHome
							featured={featured}
							onOpen={shelfProps.onOpen}
							onShop={shop}
							stocked={goods.length}
						/>
					) : null}

					{isItemsTab(tab) ? (
						<StoreItems
							{...shelfProps}
							goods={goods.filter(
								(good) =>
									good.type !== "taunts" && itemsTabOf(good.type) === tab
							)}
							key={tab}
							onType={(next: GoodType | null) =>
								go({ tab, type: next === "taunts" ? null : next })
							}
							type={type}
							types={types[tab]}
							what={TAB_GOODS[tab]}
						/>
					) : null}

					{tab === "taunts" ? (
						<StoreItems
							{...shelfProps}
							goods={goods.filter((good) => good.type === "taunts")}
							key="taunts"
							onType={() => undefined}
							type="taunts"
							types={null}
							what="taunts"
						/>
					) : null}

					{tab === "spells" && spells ? (
						<div className="mc-shelf">
							<SpellShelf
								mode={spells.mode}
								onBuySpell={onBuySpell}
								ownedSpellItems={ownedSpellItems}
								snapshot={snapshot}
								spellShards={spellShards}
							/>
						</div>
					) : null}

					{tab === "mann-co" ? (
						<StoreOffers
							authenticated={authenticated}
							offers={offers}
							pass={pass}
							perks={passPerks(snapshot.season)}
						/>
					) : null}
				</section>

				<footer className="mc-foot">
					{tab === "home" ? null : (
						<button
							className="mc-btn mc-btn--quiet"
							data-sound="tab"
							onClick={() => go(HOME)}
							type="button"
						>
							<span aria-hidden="true">«</span> Back
						</button>
					)}
					<button
						aria-label={
							inCart.length === 1
								? "Your cart, 1 item"
								: `Your cart, ${inCart.length} items`
						}
						className="mc-cartbtn"
						data-sound="panel-open"
						data-testid="store-cart-button"
						onClick={openCart}
						type="button"
					>
						<Image
							alt=""
							height={122}
							src="/assets/tf2/store/cart.webp"
							unoptimized
							width={128}
						/>
						<b>({inCart.length})</b>
					</button>
					{inCart.length > 0 ? (
						<button
							className="mc-btn mc-btn--go"
							data-sound="panel-open"
							onClick={openCart}
							type="button"
						>
							Checkout
						</button>
					) : null}
				</footer>
			</div>

			{preview ? (
				<StorePreview
					authenticated={authenticated}
					catalog={catalog}
					good={preview}
					inCart={cartIds.includes(preview.id)}
					me={me}
					meState={meState}
					onAdd={(good) => cart.add(good.id)}
					onCheckout={openCart}
					onClose={() => setPreviewId(null)}
					onRemove={(good) => cart.remove(good.id)}
					owned={ownsGood(preview, owned)}
					season={snapshot.season}
					you={you}
				/>
			) : null}

			{cartOpen ? (
				<StoreCartDialog
					authenticated={authenticated}
					buy={buy}
					goods={inCart}
					me={me}
					meState={meState}
					onClose={() => setCartOpen(false)}
					onRemove={(good) => cart.remove(good.id)}
					onShop={() => {
						setCartOpen(false);
						shop?.();
					}}
				/>
			) : null}
		</div>
	);
}
