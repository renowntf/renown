"use client";

// The signed-in merc's cosmetics: bars, owned items and loadout, kept once
// per page, with buy, equip and wear. All are optimistic: the screen changes at
// once and goes back if the API refuses.

import {
	CUSTOM_TITLE_ID,
	publicLook,
	unsoldBackground,
} from "@renown/game-data";
import { useCallback, useEffect, useSyncExternalStore } from "react";

import { Store } from "@/lib/shared-store";
import { steamRequiredOf } from "@/lib/steam-required";

import { adoptTauntBar, tauntBarVersion } from "../lobby/use-taunt-bar";
import { catalogItem, loadCatalog, sourceOf } from "./catalog-store";
import {
	type Answer,
	ERROR,
	LOADING,
	loadingSnapshot,
	MISSING,
} from "./cosmetics-answer";
import { askCosmetics } from "./cosmetics-request";
import { parseMe, parseMeSteamId, parseMeUpdate } from "./parse-cosmetics";
import { record, text } from "./parse-loose";
import { setLooks } from "./player-looks";
import type { CosmeticSlot, CosmeticSource, CosmeticsMe } from "./types";

/**
 * How a buy ended. "unsure" when the API's answer got lost and the wallet
 * could not be read after it: the bars may be spent. Buying again is safe,
 * the API never sells a merc the same item twice.
 */
export type BuyAnswer = "bought" | "refused" | "unsure";

const meStore = new Store<Answer<CosmeticsMe>>(LOADING);
let meAskedAt = 0;
/** The question on its way, answered true when it brought the wallet. */
let meAsking: Promise<boolean> | null = null;
/** Bumped by every buy and equip, so an older GET never overwrites them. */
let meVersion = 0;
/** Who "me" is, when the API says: your own look in lists follows the locker. */
let meSteamId: string | undefined;
const pendingBuys = new Map<string, Promise<BuyAnswer>>();
const equipTokens = new Map<CosmeticSlot, number>();
const weaponTokens = new Map<string, number>();
const sheenTokens = new Map<string, number>();

/** Asks the API for the wallet. True once its answer is on the screen. */
function loadMe(force = false): Promise<boolean> {
	if (meAsking) {
		// What was asked before a spend may not show it, so ask again after.
		return force ? meAsking.then(() => loadMe(true)) : meAsking;
	}
	if (!force && Date.now() - meAskedAt < 30_000) {
		return Promise.resolve(false);
	}
	meAskedAt = Date.now();
	const version = meVersion;
	const barVersion = tauntBarVersion();
	meAsking = askCosmetics("/me")
		.then((reply) => {
			const known = meStore.get().status === "ready";
			if (version !== meVersion && known) {
				return false;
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
			meAsking = null;
		});
	return meAsking;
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

/** Lays what the server answered over our optimistic guess. */
function applyServer(answer: unknown): boolean {
	const update = parseMeUpdate(answer);
	if (!update) {
		return false;
	}
	patchMe((me) => ({ ...me, ...update }));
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
 * something out elsewhere (the season pass). */
export function reloadMyCosmetics(): void {
	void loadMe(true);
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
		return Promise.resolve("refused");
	}
	if (current.data.owned.includes(itemId)) {
		return Promise.resolve("bought");
	}
	const source = sourceOf(itemId);
	if (source?.kind === "earned") {
		return Promise.resolve("refused");
	}
	const price = priceOf(source);
	if (price !== null && price > current.data.bars) {
		return Promise.resolve("refused");
	}
	const spent = price ?? 0;
	patchMe((me) => ({
		...me,
		bars: me.bars - spent,
		owned: [...me.owned, itemId],
	}));
	const run = (async (): Promise<BuyAnswer> => {
		const reply = await askCosmetics("/buy", {
			body: { itemId },
			method: "POST",
		});
		if (reply?.ok) {
			if (!applyServer(reply.answer) || price === null) {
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
			return "refused";
		}
		const after = meStore.get();
		if (sure && after.status === "ready") {
			return after.data.owned.includes(itemId) ? "bought" : "refused";
		}
		return "unsure";
	})().finally(() => {
		pendingBuys.delete(itemId);
	});
	pendingBuys.set(itemId, run);
	return run;
}

async function equipItem(
	kind: CosmeticSlot,
	itemId: string | null
): Promise<boolean> {
	const current = meStore.get();
	if (current.status !== "ready") {
		return false;
	}
	const before = current.data.equipped[kind];
	if ((itemId ?? undefined) === before) {
		return true;
	}
	// A background that is never sold is no Catalog item: the API knows
	// whether this merc's cleared missions unlocked it.
	if (
		itemId !== null &&
		!current.data.owned.includes(itemId) &&
		!unsoldBackground(kind, itemId)
	) {
		const item = catalogItem(itemId);
		if (!item || item.source.kind !== "free") {
			return false;
		}
	}
	const token = (equipTokens.get(kind) ?? 0) + 1;
	equipTokens.set(kind, token);
	const setSlot = (value: string | undefined) =>
		patchMe((me) => {
			const equipped = { ...me.equipped };
			if (value === undefined) {
				delete equipped[kind];
			} else {
				equipped[kind] = value;
			}
			if (kind === "title") {
				delete equipped.titleText;
				if (value === CUSTOM_TITLE_ID && me.titleText) {
					equipped.titleText = me.titleText;
				}
			}
			return { ...me, equipped };
		});
	setSlot(itemId ?? undefined);
	const reply = await askCosmetics("/equip", {
		body: { itemId, kind },
		method: "PUT",
	});
	const latest = equipTokens.get(kind) === token;
	if (reply?.ok) {
		if (latest) {
			applyServer(reply.answer);
		}
		return true;
	}
	if (latest) {
		setSlot(before);
	}
	return false;
}

/** Puts an owned Australium weapon on, or takes it off. Each weapon is its
 * own switch: the others stay as they are. */
async function wearWeapon(itemId: string, worn: boolean): Promise<boolean> {
	const current = meStore.get();
	if (current.status !== "ready" || !current.data.owned.includes(itemId)) {
		return false;
	}
	const before = !current.data.weaponsOff.includes(itemId);
	if (before === worn) {
		return true;
	}
	const token = (weaponTokens.get(itemId) ?? 0) + 1;
	weaponTokens.set(itemId, token);
	const setWorn = (on: boolean) =>
		patchMe((me) => {
			const others = me.weaponsOff.filter((id) => id !== itemId);
			return { ...me, weaponsOff: on ? others : [...others, itemId] };
		});
	setWorn(worn);
	const reply = await askCosmetics("/weapon", {
		body: { itemId, worn },
		method: "PUT",
	});
	const latest = weaponTokens.get(itemId) === token;
	if (reply?.ok) {
		if (latest) {
			applyServer(reply.answer);
		}
		return true;
	}
	if (latest) {
		setWorn(before);
	}
	return false;
}

/** Puts an owned sheen on one weapon, or with null lets the weapon follow
 * the sheen slot again. Each weapon has its own pick. */
async function putSheenOn(
	weapon: string,
	itemId: string | null
): Promise<boolean> {
	const current = meStore.get();
	if (
		current.status !== "ready" ||
		(itemId !== null && !current.data.owned.includes(itemId))
	) {
		return false;
	}
	const before = current.data.weaponSheens[weapon] ?? null;
	if (before === itemId) {
		return true;
	}
	const token = (sheenTokens.get(weapon) ?? 0) + 1;
	sheenTokens.set(weapon, token);
	const setPick = (pick: string | null) =>
		patchMe((me) => {
			const { [weapon]: _old, ...others } = me.weaponSheens;
			return {
				...me,
				weaponSheens: pick === null ? others : { ...others, [weapon]: pick },
			};
		});
	setPick(itemId);
	const reply = await askCosmetics("/weapon-sheen", {
		body: { itemId, weapon },
		method: "PUT",
	});
	const latest = sheenTokens.get(weapon) === token;
	if (reply?.ok) {
		if (latest) {
			applyServer(reply.answer);
		}
		return true;
	}
	if (latest) {
		setPick(before);
	}
	return false;
}

/**
 * Saves the merc's own words for their custom title and puts it on. Null once
 * saved, else why not: only the API knows which words it prints, so this one
 * waits for the answer.
 */
async function putTitleText(words: string): Promise<string | null> {
	const reply = await askCosmetics("/title-text", {
		body: { text: words },
		method: "PUT",
	});
	if (reply?.ok) {
		if (!applyServer(reply.answer)) {
			void loadMe(true);
		}
		return null;
	}
	return (
		text(record(reply?.answer)?.error) ??
		"That did not save. Try again in a moment."
	);
}

/**
 * The signed-in merc's bars, owned items and loadout, with buy, equip (a
 * slot), wear (an Australium weapon, which has no slot), setSheen (a sheen on
 * one weapon, by the weapon's roster id) and setTitle (the words on a custom
 * title). All but setTitle are
 * optimistic: the screen changes at once and goes back if the API refuses.
 * With `enabled` false (signed out) the answer is "missing".
 */
export function useMyCosmetics(enabled: boolean): {
	answer: Answer<CosmeticsMe>;
	buy: (itemId: string) => Promise<BuyAnswer>;
	equip: (kind: CosmeticSlot, itemId: string | null) => Promise<boolean>;
	setSheen: (weapon: string, itemId: string | null) => Promise<boolean>;
	/** Null once saved, else why it was refused. */
	setTitle: (words: string) => Promise<string | null>;
	wear: (itemId: string, worn: boolean) => Promise<boolean>;
} {
	const stored = useSyncExternalStore(
		meStore.subscribe,
		meStore.get,
		loadingSnapshot
	);
	useEffect(() => {
		if (enabled) {
			void loadMe();
			loadCatalog();
		}
	}, [enabled]);
	const buy = useCallback(
		(itemId: string): Promise<BuyAnswer> =>
			enabled ? buyItem(itemId) : Promise.resolve("refused"),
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
			enabled ? putSheenOn(weapon, itemId) : Promise.resolve(false),
		[enabled]
	);
	return {
		answer: enabled ? stored : MISSING,
		buy,
		equip,
		setSheen,
		setTitle: putTitleText,
		wear,
	};
}
