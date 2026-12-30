"use client";

// The Locker's state: the catalog and your cosmetics, the open kind and hat
// filter, the picked and hovered item, the live card preview, and buying,
// equipping and playing items.
//
// Two shelves share it. The Locker ("locker") is what you have: your items
// and the ones earned in play, to wear. The Store's cosmetics section
// ("shop") is what Mann Co. sells for bars, to buy. An item for sale that
// you do not have is only in the Store.

import {
	CUSTOM_TITLE_ID,
	CUSTOM_TITLE_PLACEHOLDER,
	cleanCustomTitle,
	customTitleProblem,
	publicLook,
} from "@renown/game-data";
import { useBackState } from "@renown/ui/hooks/use-back";
import { type KeyboardEvent, useMemo, useRef, useState } from "react";

import { sentenceCase } from "@/lib/sentence-case";

import { notBoughtWords } from "../cosmetics/me-words";
import {
	type CardLook,
	COSMETIC_KINDS,
	type CosmeticItem,
	type CosmeticKind,
	type CosmeticLoadout,
	isCosmeticSlot,
	wearsItem,
	wornId,
} from "../cosmetics/types";
import {
	lookOf,
	useCosmeticCatalog,
	useMyCosmetics,
} from "../cosmetics/use-cosmetics";
import { failPurchaseFx, playPurchaseFx } from "../purchase/purchase-receipt";
import { isSoundId, playSound } from "../sound";
import type { OwnTitle } from "./custom-title";
import {
	fitsClass,
	type HatFilter,
	hasClassFilter,
	priceOf,
	qualityKind,
	VISITOR_BASE,
} from "./locker-view-items";

export interface LockerYou {
	image: string | null;
	name: string;
	steamId: string | null;
}

export type LockerMode = "locker" | "shop";

/** True for an item Mann Co. sells for Australium bars. */
export function forSale(item: CosmeticItem): boolean {
	return priceOf(item) !== null;
}

export function useLocker({
	authenticated,
	initialKind,
	mode = "locker",
	you,
}: {
	authenticated: boolean;
	initialKind: CosmeticKind;
	mode?: LockerMode;
	you?: LockerYou;
}) {
	const catalogAnswer = useCosmeticCatalog();
	const {
		answer: meAnswer,
		buy,
		equip,
		setTitle,
		wear,
	} = useMyCosmetics(authenticated);
	const catalog = catalogAnswer.status === "ready" ? catalogAnswer.data : null;
	const me = meAnswer.status === "ready" ? meAnswer.data : null;

	const [kind, setKind] = useState<CosmeticKind>(initialKind);
	const [hatFilter, setHatFilter] = useBackState<HatFilter>(
		`${mode}:hat-filter`,
		"all"
	);
	// /locker?item=<id> opens with that item picked (a link from a reward).
	const [selectedId, setSelectedId] = useState<string | null>(() =>
		typeof window === "undefined"
			? null
			: new URLSearchParams(window.location.search).get("item")
	);
	const [hoveredId, setHoveredId] = useState<string | null>(null);
	const [busy, setBusy] = useState(false);
	const [note, setNote] = useState<string | null>(null);
	// The words being typed for the custom title; null shows the kept ones.
	const [titleDraft, setTitleDraft] = useState<string | null>(null);
	const [titleError, setTitleError] = useState<string | null>(null);
	const typedTitle = titleDraft ?? me?.titleText ?? "";
	const gridRef = useRef<HTMLDivElement>(null);

	const owned = useMemo(() => new Set(me?.owned ?? []), [me]);
	// Signed out, nothing is worn: the card shows only what is being tried on.
	const equipped: CosmeticLoadout = useMemo(() => me?.equipped ?? {}, [me]);

	const has = (item: CosmeticItem) =>
		item.source.kind === "free" || owned.has(item.id);
	const wears = (item: CosmeticItem) => me !== null && wearsItem(me, item);

	const items = useMemo(() => {
		if (!catalog) {
			return [];
		}
		const rank = (item: CosmeticItem) =>
			item.source.kind === "free" || owned.has(item.id)
				? 0
				: item.source.kind === "bars"
					? 1
					: 2;
		// The shop sells, the Locker holds: an item for sale you do not have
		// is on the Store's shelf, not in the Locker.
		const onShelf = (item: CosmeticItem) =>
			mode === "shop"
				? forSale(item)
				: !forSale(item) || item.source.kind === "free" || owned.has(item.id);
		// In the shop what you can buy comes first, what you have last.
		const shopRank = (item: CosmeticItem) => (owned.has(item.id) ? 1 : 0);
		return catalog
			.filter(
				(item) =>
					item.kind === kind &&
					onShelf(item) &&
					(!hasClassFilter(kind) || fitsClass(item, hatFilter))
			)
			.map((item, index) => ({ index, item }))
			.sort(
				(a, b) =>
					(mode === "shop"
						? shopRank(a.item) - shopRank(b.item)
						: rank(a.item) - rank(b.item)) ||
					(priceOf(a.item) ?? 0) - (priceOf(b.item) ?? 0) ||
					a.index - b.index
			)
			.map((entry) => entry.item);
	}, [catalog, hatFilter, kind, mode, owned]);

	const selected =
		items.find((item) => item.id === selectedId) ??
		// The Locker opens on what you wear; the Store on what is for sale.
		(mode === "locker"
			? items.find((item) => item.id === wornId(equipped, kind))
			: items.find((item) => !owned.has(item.id))) ??
		items[0] ??
		null;
	const hovered = catalog?.find((item) => item.id === hoveredId) ?? null;
	const previewItem = hovered ?? selected;

	const base = authenticated
		? {
				avatarUrl: you?.image ?? null,
				displayName: you?.name || "Mercenary",
				...(you?.steamId ? { steamId: you.steamId } : {}),
			}
		: VISITOR_BASE;
	const previewLoadout: CosmeticLoadout =
		previewItem && isCosmeticSlot(previewItem.kind)
			? {
					...equipped,
					[previewItem.kind]: previewItem.id,
					...(previewItem.id === CUSTOM_TITLE_ID
						? {
								titleText:
									cleanCustomTitle(typedTitle) || CUSTOM_TITLE_PLACEHOLDER,
							}
						: {}),
				}
			: equipped;
	// As others see it: a pose moves once you own its animated upgrade.
	const previewLook: CardLook = lookOf(
		base,
		publicLook(previewLoadout, me?.owned ?? []),
		catalog ?? []
	);
	const previewing =
		previewItem !== null &&
		isCosmeticSlot(previewItem.kind) &&
		equipped[previewItem.kind] !== previewItem.id;

	const counts = useMemo(() => {
		const result = new Map<CosmeticKind, { have: number; total: number }>();
		for (const entry of COSMETIC_KINDS) {
			result.set(entry, { have: 0, total: 0 });
		}
		for (const item of catalog ?? []) {
			const count = result.get(item.kind);
			// The shop counts what is sold; the Locker the whole catalog, so
			// "3/11" says how much of a kind you have collected.
			if (count && (mode === "locker" || forSale(item))) {
				count.total += 1;
				if (item.source.kind === "free" || owned.has(item.id)) {
					count.have += 1;
				}
			}
		}
		return result;
	}, [catalog, mode, owned]);

	/** For the Locker: how many items of the open kind the Store sells that
	 * you do not have. */
	const inStore = useMemo(
		() =>
			(catalog ?? []).filter(
				(item) =>
					item.kind === kind &&
					forSale(item) &&
					!owned.has(item.id) &&
					(!hasClassFilter(kind) || fitsClass(item, hatFilter))
			).length,
		[catalog, hatFilter, kind, owned]
	);

	function pickKind(next: CosmeticKind) {
		setKind(next);
		setSelectedId(null);
		setHoveredId(null);
		setNote(null);
		setTitleError(null);
	}

	function select(item: CosmeticItem) {
		setSelectedId(item.id);
		setNote(null);
		setTitleError(null);
	}

	/** Arrow keys walk the grid like the backpack; selection follows focus. */
	function onGridKey(event: KeyboardEvent<HTMLDivElement>) {
		const cells = Array.from(
			gridRef.current?.querySelectorAll<HTMLButtonElement>('[role="option"]') ??
				[]
		);
		const from = cells.indexOf(event.target as HTMLButtonElement);
		if (from < 0 || cells.length === 0) {
			return;
		}
		const top = cells[0]?.offsetTop ?? 0;
		const columns = Math.max(
			1,
			cells.filter((cell) => cell.offsetTop === top).length
		);
		const moves: Record<string, number> = {
			ArrowDown: columns,
			ArrowLeft: -1,
			ArrowRight: 1,
			ArrowUp: -columns,
			End: cells.length,
			Home: -cells.length,
		};
		const step = moves[event.key];
		if (step === undefined) {
			return;
		}
		event.preventDefault();
		const to = Math.min(cells.length - 1, Math.max(0, from + step));
		const cell = cells[to];
		const item = items[to];
		if (cell && item) {
			cell.focus();
			select(item);
		}
	}

	async function doBuy(item: CosmeticItem, button: HTMLButtonElement) {
		const price = priceOf(item);
		if (!me || price === null || busy) {
			return;
		}
		setBusy(true);
		setNote(null);
		const before = me.bars;
		const answered = await buy(item.id);
		setBusy(false);
		if (answered === "bought") {
			playPurchaseFx({
				balance: Math.max(0, before - price),
				currency: "bars",
				detail: sentenceCase(qualityKind(item).toLowerCase()),
				from: button,
				image: item.image ?? null,
				item: item.name,
				price,
				target: "loadout",
			});
			setNote(
				item.kind === "australium"
					? `${item.name} is yours, and it is on. You can take it off in your Loadout.`
					: item.id === CUSTOM_TITLE_ID
						? `${item.name} is yours. Write your words in your Loadout.`
						: `${item.name} is yours. Equip it to wear it.`
			);
		} else {
			failPurchaseFx(button);
			setNote(notBoughtWords(answered));
		}
	}

	async function doEquip(
		item: CosmeticItem,
		on: boolean,
		button: HTMLButtonElement
	) {
		if (busy) {
			return;
		}
		// The shelf may have opened on it because it was worn: it stays the one
		// on the card once it is off, with the note and the button about it.
		setSelectedId(item.id);
		setBusy(true);
		setNote(null);
		// An Australium weapon has no slot: each one is its own switch.
		const ok = isCosmeticSlot(item.kind)
			? await equip(item.kind, on ? item.id : null)
			: await wear(item.id, on);
		setBusy(false);
		if (ok) {
			// The game server reads a weapon look again when the merc spawns.
			const when =
				item.kind === "australium" || item.kind === "sheen"
					? " Your weapons change at your next spawn."
					: "";
			setNote(
				`${on ? `Wearing ${item.name}.` : `${item.name} taken off.`}${when}`
			);
		} else {
			failPurchaseFx(button);
			setNote("That did not save. Try again in a moment.");
		}
	}

	/** Saves the words typed for the custom title, and puts it on. */
	async function saveTitle() {
		const words = cleanCustomTitle(typedTitle);
		const problem = customTitleProblem(words);
		if (busy || problem) {
			setTitleError(problem);
			return;
		}
		setBusy(true);
		setNote(null);
		const refusal = await setTitle(words);
		setBusy(false);
		setTitleError(refusal);
		if (refusal === null) {
			setTitleDraft(null);
			setNote(`Wearing "${words}".`);
		}
	}

	const ownTitle: OwnTitle = {
		error: titleError,
		kept: me?.titleText ?? null,
		onSave: saveTitle,
		onType: (typed) => {
			setTitleDraft(typed);
			setTitleError(null);
		},
		typed: typedTitle,
	};

	function playNoise(item: CosmeticItem) {
		if (item.sound && isSoundId(item.sound)) {
			playSound(item.sound);
		}
	}

	const bars = me?.bars ?? 0;
	const kindHave = counts.get(kind) ?? { have: 0, total: 0 };

	return {
		bars,
		busy,
		catalog,
		catalogAnswer,
		counts,
		doBuy,
		doEquip,
		equipped,
		gridRef,
		has,
		hatFilter,
		inStore,
		items,
		kind,
		kindHave,
		me,
		meAnswer,
		mode,
		note,
		onGridKey,
		ownTitle,
		pickKind,
		playNoise,
		previewItem,
		previewing,
		previewLook,
		select,
		selected,
		setHatFilter,
		setHoveredId,
		wears,
	};
}

export type LockerState = ReturnType<typeof useLocker>;
