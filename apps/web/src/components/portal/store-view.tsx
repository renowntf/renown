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
//   Lobby      backgrounds for the home lobby and loading screens, on the
//              same grid
//   Spells     weapon spells for Australium bars earned in play: sold here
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
import { useContext, useMemo, useState } from "react";

import { useTauntSources } from "../cosmetics/catalog-store";
import { meStateOf } from "../cosmetics/me-words";
import { reloadMyCosmetics, useMyCosmetics } from "../cosmetics/my-cosmetics";
import { type CosmeticItem, tauntsOwned } from "../cosmetics/types";
import { useCosmeticCatalog } from "../cosmetics/use-cosmetics";
import type { PlayGate } from "../enlistment";
import { ownedSet } from "../lobby/taunts";
import { ServerNow } from "../playlist-data";
import { NewMark } from "../shell/new-mark";
import { useMarks, usePublishScope } from "../shell/new-marks";
import { useTabSlide } from "../tab-slide";
import { useOneSheet } from "../use-one-sheet";
import type { LockerYou } from "./locker-view-state";
import { storeThing } from "./new-things";
import { usePublishOwnedCosmetics } from "./owned-cosmetic-marks";
import { AuthStrip } from "./shared";
import { isKindShelf } from "./shelves";
import { StoreCartDialog } from "./store-cart-dialog";
import {
	cosmeticGoods,
	featuredGoods,
	type GoodType,
	goodsInSeason,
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
import { StorePurse } from "./store-purse";
import {
	cosmeticStock,
	spellShelf,
	storeTabs,
	tauntStock,
} from "./store-shelves";
import { SpellShelf } from "./store-spells";
import { useMyCart } from "./use-my-cart";
import { useStorePlace } from "./use-store-place";

import "../../styles/mann-co.css";

const TAB_LABELS: Readonly<Record<StoreTab, string>> = {
	backgrounds: "Lobby",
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
	backgrounds: "backgrounds",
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
	const perks = [
		"Private servers",
		"6 extra contract slots",
		"A new title every month",
	];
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
	you,
}: {
	authenticated: boolean;
	/** The play gate (R-09): with web buying off, Spells stand only while
	 *  it says open, as the game sells them then. */
	gate: PlayGate;
	onBuySpell: (item: SpellShopItem, slot: WeaponSlot) => Promise<void>;
	ownedSpellItems: ReadonlySet<string>;
	snapshot: PortalSnapshot;
	you?: LockerYou;
}) {
	// Only what the server lists as on sale. The pass and the money shelf are
	// not drawn at all while nothing can be bought and delivered.
	const pass = snapshot.shopItems.find((item) => item.kind === "subscription");
	const offers = snapshot.shopItems.filter(
		(item) => item.kind !== "subscription"
	);

	const { answer: mine, buy, steamId } = useMyCosmetics(authenticated);
	const me = mine.status === "ready" ? mine.data : null;
	const meState = meStateOf(mine);
	const owned = useMemo(
		() => (me ? ownedSet(tauntsOwned(me)) : NO_OWNED),
		[me]
	);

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
			backgrounds: [],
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

	const slide = useTabSlide({
		ids: tabs,
		onPick: (next) => go({ tab: next, type: null }),
		value: tab,
	});

	const cart = useMyCart({
		authenticated,
		goods,
		meState,
		owned,
		steamId: steamId ?? you?.steamId ?? null,
	});
	const inCart = cart.goods;
	const [cartOpen, setCartOpen] = useState(false);
	const { sheet, ...previews } = useOneSheet<string>();
	const preview = sheet && goods.find((good) => good.id === sheet.of);

	// This week's front window, the same for everyone until Monday. A page
	// drawn on the server counts from the time it was drawn (ServerNow).
	const serverNow = useContext(ServerNow);
	const [week] = useState(() => storeWeekOf(serverNow ?? Date.now()));
	const theme = snapshot.seasonalTheme?.id;
	const featured = useMemo(
		() => featuredGoods(goodsInSeason(goods, theme), week, FRONT_WINDOW, owned),
		[goods, owned, theme, week]
	);

	const catalogState =
		catalogAnswer.status === "ready" || catalogAnswer.status === "loading"
			? catalogAnswer.status
			: "down";
	const shelfProps = {
		cartIds: cart.ids,
		onOpen: (good: StoreGood) => previews.open(good.id),
		owned,
		state: catalogState,
	} as const;
	const shop = firstShelf ? () => go({ tab: firstShelf, type: null }) : null;

	function openCart() {
		if (authenticated) {
			// The bars on screen may be old: Checkout goes by them.
			reloadMyCosmetics();
		}
		previews.shut();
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
						ref={slide.row}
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
					<StorePurse
						authenticated={authenticated}
						bars={me?.bars ?? null}
						count={cart.goods.length}
						held={cart.hold !== null}
						meState={meState}
						onCart={openCart}
					/>
				</header>

				{slide.shown.map((entry) => (
					<section
						aria-label={TAB_LABELS[entry]}
						className="mc-stage"
						data-section={entry}
						id={entry === slide.open ? "st-panel" : undefined}
						key={entry}
						role="tabpanel"
						{...slide.pane(entry)}
					>
						{entry === "home" ? (
							<StoreHome
								featured={featured}
								loading={catalogState === "loading"}
								onOpen={shelfProps.onOpen}
								onShop={shop}
								stocked={goods.length}
							/>
						) : null}

						{isItemsTab(entry) ? (
							<StoreItems
								{...shelfProps}
								classed={entry !== "card" && entry !== "backgrounds"}
								goods={goods.filter(
									(good) =>
										good.type !== "taunts" && itemsTabOf(good.type) === entry
								)}
								key={entry}
								onType={(next: GoodType | null) =>
									go({ tab: entry, type: next === "taunts" ? null : next })
								}
								type={entry === tab ? type : null}
								types={types[entry]}
								what={TAB_GOODS[entry]}
							/>
						) : null}

						{entry === "taunts" ? (
							<StoreItems
								{...shelfProps}
								classed
								goods={goods.filter((good) => good.type === "taunts")}
								key="taunts"
								onType={() => undefined}
								type="taunts"
								types={null}
								what="taunts"
							/>
						) : null}

						{entry === "spells" && spells ? (
							<div className="mc-shelf">
								<SpellShelf
									bars={me?.bars ?? 0}
									mode={spells.mode}
									onBuySpell={onBuySpell}
									ownedSpellItems={ownedSpellItems}
									snapshot={snapshot}
								/>
							</div>
						) : null}

						{entry === "mann-co" ? (
							<StoreOffers
								authenticated={authenticated}
								offers={offers}
								pass={pass}
								perks={passPerks(snapshot.season)}
							/>
						) : null}
					</section>
				))}

				{inCart.length > 0 ? (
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
						<p className="mc-foot__count">
							{inCart.length === 1
								? "1 item in your cart"
								: `${inCart.length} items in your cart`}
						</p>
						<button
							className="mc-btn mc-btn--go"
							data-sound="panel-open"
							onClick={openCart}
							type="button"
						>
							Checkout
						</button>
					</footer>
				) : null}
			</div>

			{sheet && preview ? (
				<StorePreview
					authenticated={authenticated}
					catalog={catalog}
					good={preview}
					inCart={cart.ids.includes(preview.id)}
					key={sheet.key}
					me={me}
					meState={meState}
					onAdd={cart.add}
					onCheckout={openCart}
					onClose={sheet.close}
					onRemove={cart.remove}
					onRetry={cart.onRetry}
					owned={ownsGood(preview, owned)}
					refusal={cart.refusal}
					season={snapshot.season}
					you={you}
				/>
			) : null}

			{cartOpen ? (
				<StoreCartDialog
					authenticated={authenticated}
					buy={buy}
					goods={inCart}
					hold={cart.hold}
					me={me}
					meState={meState}
					onClose={() => setCartOpen(false)}
					onRemove={cart.remove}
					onRetry={cart.onRetry}
					onShop={() => {
						setCartOpen(false);
						shop?.();
					}}
					still={cart.still}
				/>
			) : null}
		</div>
	);
}
