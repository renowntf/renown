"use client";

// The signed-in merc's cosmetics: bars, owned items and loadout, kept once
// per page, with buy, equip and wear. All are optimistic: the screen changes at
// once and goes back if the API refuses.

import { publicLook } from "@renown/game-data";
import { useCallback, useEffect, useSyncExternalStore } from "react";

import { Store } from "@/lib/shared-store";
import { steamRequiredOf } from "@/lib/steam-required";
import { onTabReturn } from "@/lib/tab-return";

import {
	adoptTauntBar,
	forgetTauntBar,
	tauntBarVersion,
} from "../lobby/use-taunt-bar";
import { loadCatalog, sourceOf } from "./catalog-store";
import {
	type Answer,
	ERROR,
	LOADING,
	loadingSnapshot,
	MISSING,
} from "./cosmetics-answer";
import { askCosmetics, type Reply } from "./cosmetics-request";
import {
	forgetPicks,
	picksOnTheirWay,
	putInSlot,
	putSheenOn,
	putTitleText,
	switchWeapon,
	type Wallet,
} from "./my-wear";
import { parseMe, parseMeSteamId, parseMeUpdate } from "./parse-cosmetics";
import { record } from "./parse-loose";
import { setLooks } from "./player-looks";
import type { CosmeticSlot, CosmeticSource, CosmeticsMe } from "./types";

/** A buy that sold nothing: why, when the API said it, else null. */
export interface BuyRefusal {
	refused: string | null;
}

/**
 * How a buy ended. "unsure" when the API's answer got lost and the wallet
 * could not be read after it: the bars may be spent. Buying again is safe,
 * the API never sells a merc the same item twice.
 */
export type BuyAnswer = "bought" | "unsure" | BuyRefusal;

const REFUSED: BuyRefusal = { refused: null };

/** The API's own words for a merc: a refusal, or a 503 while it is busy. Any
 * other failure has none. */
function refusalOf(reply: Reply | null): BuyRefusal {
	const said =
		reply &&
		((reply.status >= 400 && reply.status < 500) || reply.status === 503)
			? record(reply.answer)?.error
			: null;
	return typeof said === "string" && said.trim()
		? { refused: said.trim() }
		: REFUSED;
}

const meStore = new Store<Answer<CosmeticsMe>>(LOADING);
let meAskedAt = 0;
/** The question on its way, answered true when it brought the wallet. */
let meAsking: Promise<boolean> | null = null;
/** Bumped by every buy and equip, so an older GET never overwrites them. */
let meVersion = 0;
/** A wallet was dropped while picks were on their way: ask once they land. */
let meMissed = false;
/** Who "me" is, when the API says: your own look in lists follows the locker. */
let meSteamId: string | undefined;
/** Bumped when a session ends: an answer asked for before it is dropped. */
let session = 0;
const pendingBuys = new Map<string, Promise<BuyAnswer>>();

/** Your own cosmetics as this page has them now. */
export const myCosmetics = meStore.get;

/** Another number once the merc has signed out: what was started before it
 * belongs to somebody else's page. */
export const walletSession = (): number => session;

/** Asks the API for the wallet. True once its answer is on the screen. */
function loadMe(force = false): Promise<boolean> {
	const asked = session;
	if (meAsking) {
		// What was asked before a spend may not show it, so ask again after.
		return force
			? meAsking.then(() => (asked === session ? loadMe(true) : false))
			: meAsking;
	}
	if (!force && Date.now() - meAskedAt < 30_000) {
		return Promise.resolve(false);
	}
	meAskedAt = Date.now();
	const version = meVersion;
	const barVersion = tauntBarVersion();
	const run: Promise<boolean> = askCosmetics("/me")
		.then((reply) => {
			if (asked !== session) {
				return false;
			}
			const known = meStore.get().status === "ready";
			if (version !== meVersion && known) {
				if (picksOnTheirWay()) {
					meMissed = true;
					return false;
				}
				// It may have brought new bars, so ask again.
				meAsking = null;
				return loadMe(true);
			}
			const feature = reply && steamRequiredOf(reply.status, reply.answer);
			if (feature) {
				meStore.set({ feature, status: "steam" });
				return false;
			}
			if (
				reply &&
				(reply.status === 401 || reply.status === 403 || reply.status === 404)
			) {
				if (reply.status === 401) {
					// Nobody is signed in: whoever signs in next is asked for at once.
					meAskedAt = 0;
				}
				meStore.set(MISSING);
				return false;
			}
			const me = reply?.ok ? parseMe(reply.answer) : null;
			if (!me) {
				meAskedAt = 0;
				// One failed look does not empty a locker that is open.
				if (!known) {
					meStore.set(ERROR);
				}
				return false;
			}
			meSteamId = parseMeSteamId(reply?.answer) ?? meSteamId;
			meStore.set({ data: me, status: "ready" });
			adoptTauntBar(me.tauntBar, barVersion, meSteamId ?? null);
			return true;
		})
		.catch(() => {
			meAskedAt = 0;
			return false;
		})
		.finally(() => {
			if (meAsking === run) {
				meAsking = null;
			}
		});
	meAsking = run;
	return run;
}

function patchMe(change: (me: CosmeticsMe) => CosmeticsMe): void {
	const current = meStore.get();
	if (current.status === "ready") {
		meVersion += 1;
		const next = change(current.data);
		meStore.set({ data: next, status: "ready" });
		// Your own row in a list or the party bar changes with the locker, with
		// no wait for the kept look to grow old.
		const { equipped, owned } = current.data;
		if (meSteamId && (next.equipped !== equipped || next.owned !== owned)) {
			// As others see it: a pose moves once its upgrade is owned.
			const data = publicLook(next.equipped, next.owned);
			setLooks([[meSteamId, { data, status: "ready" }]]);
		}
	}
}

/** Lays what the server answered over our optimistic guess. A buy puts nothing
 * on, so its answer may be older than a pick: what is worn then stays. */
function applyServer(answer: unknown, bought = false): boolean {
	const update = parseMeUpdate(answer);
	if (!update) {
		return false;
	}
	patchMe((me) => ({
		...me,
		...update,
		...(bought && {
			equipped: me.equipped,
			titleText: me.titleText,
			weaponSheens: me.weaponSheens,
			weaponsOff: me.weaponsOff,
		}),
	}));
	return true;
}

/**
 * The wallet after a spend outside the Catalog (a spell, use-spell-shop.ts):
 * the bars the API answered with, for the purse, the Store and the cart.
 */
export function setMyBars(bars: number): void {
	patchMe((me) => ({ ...me, bars: Math.max(0, Math.floor(bars)) }));
}

/** Asks the API for the wallet again: after it refused a spend, or paid
 * something out elsewhere (the season pass), or for a Try again. */
export function reloadMyCosmetics(): void {
	const { status } = meStore.get();
	if (status === "error" || status === "missing") {
		meStore.set(LOADING);
	}
	void loadMe(true);
}

/**
 * Forgets all this page knows of the merc whose session ended: the next one to
 * sign in here starts from nothing, and an answer still on its way is dropped.
 */
export function forgetMyCosmetics(): void {
	session += 1;
	meAskedAt = 0;
	meAsking = null;
	meSteamId = undefined;
	meMissed = false;
	pendingBuys.clear();
	forgetPicks();
	meStore.set(LOADING);
	forgetTauntBar();
}

/** Reads the wallet and the Catalog now, and the wallet again when the merc
 * comes back to the tab: bars are earned in the game and spent in other tabs.
 * Returns the way to stop. */
export function watchMyCosmetics(): () => void {
	void loadMe();
	loadCatalog();
	return onTabReturn(() => void loadMe());
}

function priceOf(source: CosmeticSource | undefined): number | null {
	if (!source) {
		return null;
	}
	if (source.kind === "bars") {
		return source.bars;
	}
	return source.kind === "free" ? 0 : null;
}

export function buyItem(itemId: string): Promise<BuyAnswer> {
	// A second click while the first is on its way gets the same answer and
	// spends nothing more.
	const pending = pendingBuys.get(itemId);
	if (pending) {
		return pending;
	}
	const current = meStore.get();
	if (current.status !== "ready") {
		return Promise.resolve(REFUSED);
	}
	if (current.data.owned.includes(itemId)) {
		return Promise.resolve("bought");
	}
	const source = sourceOf(itemId);
	if (source?.kind === "earned") {
		return Promise.resolve(REFUSED);
	}
	const price = priceOf(source);
	if (price !== null && price > current.data.bars) {
		return Promise.resolve(REFUSED);
	}
	const spent = price ?? 0;
	const asked = session;
	patchMe((me) => ({
		...me,
		bars: me.bars - spent,
		owned: [...me.owned, itemId],
	}));
	const run: Promise<BuyAnswer> = (async (): Promise<BuyAnswer> => {
		const reply = await askCosmetics("/buy", {
			body: { itemId },
			method: "POST",
		});
		if (asked !== session) {
			return reply?.ok ? "bought" : "unsure";
		}
		if (reply?.ok) {
			if (!applyServer(reply.answer, true) || price === null) {
				void loadMe(true);
			}
			return "bought";
		}
		patchMe((me) => ({
			...me,
			bars: me.bars + spent,
			owned: me.owned.filter((id) => id !== itemId),
		}));
		// The wallet on screen was wrong (bars spent in another tab), or the
		// answer got lost after the API had sold it: the API says which.
		const sure = await loadMe(true);
		if (reply && reply.status < 500) {
			return refusalOf(reply);
		}
		const after = meStore.get();
		if (sure && after.status === "ready") {
			return after.data.owned.includes(itemId) ? "bought" : refusalOf(reply);
		}
		return "unsure";
	})().finally(() => {
		if (pendingBuys.get(itemId) === run) {
			pendingBuys.delete(itemId);
		}
	});
	pendingBuys.set(itemId, run);
	return run;
}

const wallet: Wallet = {
	adopt: (answer) => {
		if (!applyServer(answer)) {
			void loadMe(true);
		}
	},
	me: myCosmetics,
	patch: patchMe,
	session: walletSession,
	settled: (unsure) => {
		if (unsure || meMissed) {
			meMissed = false;
			void loadMe(true);
		}
	},
};

export const equipItem = (kind: CosmeticSlot, itemId: string | null) =>
	putInSlot(wallet, kind, itemId);
export const wearWeapon = (itemId: string, worn: boolean) =>
	switchWeapon(wallet, itemId, worn);
const setSheenOn = (weapon: string, itemId: string | null) =>
	putSheenOn(wallet, weapon, itemId);
export const setTitleText = (words: string) => putTitleText(wallet, words);

/**
 * The signed-in merc's bars, owned items and loadout, with buy, equip (a
 * slot), wear (an Australium weapon, which has no slot), setSheen (a sheen on
 * one weapon, by the weapon's roster id) and setTitle (the words on a custom
 * title). All but setTitle are optimistic: the screen changes at once and goes
 * back if the API refuses.
 * With `enabled` false (signed out) the answer is "missing". `steamId` is the
 * merc the answer is about, null while that is not known.
 */
export function useMyCosmetics(enabled: boolean): {
	answer: Answer<CosmeticsMe>;
	buy: (itemId: string) => Promise<BuyAnswer>;
	equip: (kind: CosmeticSlot, itemId: string | null) => Promise<boolean>;
	setSheen: (weapon: string, itemId: string | null) => Promise<boolean>;
	/** Null once saved, else why it was refused. */
	setTitle: (words: string) => Promise<string | null>;
	steamId: string | null;
	wear: (itemId: string, worn: boolean) => Promise<boolean>;
} {
	const stored = useSyncExternalStore(
		meStore.subscribe,
		myCosmetics,
		loadingSnapshot
	);
	useEffect(() => (enabled ? watchMyCosmetics() : undefined), [enabled]);
	const buy = useCallback(
		(itemId: string): Promise<BuyAnswer> =>
			enabled ? buyItem(itemId) : Promise.resolve(REFUSED),
		[enabled]
	);
	const equip = useCallback(
		(kind: CosmeticSlot, itemId: string | null) =>
			enabled ? equipItem(kind, itemId) : Promise.resolve(false),
		[enabled]
	);
	const wear = useCallback(
		(itemId: string, worn: boolean) =>
			enabled ? wearWeapon(itemId, worn) : Promise.resolve(false),
		[enabled]
	);
	const setSheen = useCallback(
		(weapon: string, itemId: string | null) =>
			enabled ? setSheenOn(weapon, itemId) : Promise.resolve(false),
		[enabled]
	);
	return {
		answer: enabled ? stored : MISSING,
		buy,
		equip,
		setSheen,
		setTitle: setTitleText,
		steamId: (enabled && stored.status === "ready" && meSteamId) || null,
		wear,
	};
}
