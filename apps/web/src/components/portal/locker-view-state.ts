"use client";

// The Locker's state: the catalog and your cosmetics, the open kind and hat
// filter, the picked and hovered item, the live card preview, and buying,
// equipping and playing items.

import { type KeyboardEvent, useMemo, useRef, useState } from "react";

import {
	type CardLook,
	COSMETIC_KINDS,
	type CosmeticItem,
	type CosmeticKind,
	type CosmeticLoadout,
	isCosmeticSlot,
	wornId,
} from "../cosmetics/types";
import {
	lookOf,
	useCosmeticCatalog,
	useMyCosmetics,
} from "../cosmetics/use-cosmetics";
import { QUALITY_WORDS } from "../cosmetics/types";
import { failPurchaseFx, playPurchaseFx } from "../purchase/purchase-receipt";
import { isSoundId, playSound } from "../sound";
import {
	fitsClass,
	type HatFilter,
	hasClassFilter,
	KIND_ONE,
	priceOf,
	SAMPLE_BASE,
	sampleLoadout,
} from "./locker-view-items";

export interface LockerYou {
	image: string | null;
	name: string;
	steamId: string | null;
}

export function useLocker({
	authenticated,
	initialKind,
	you,
}: {
	authenticated: boolean;
	initialKind: CosmeticKind;
	you?: LockerYou;
}) {
	const catalogAnswer = useCosmeticCatalog();
	const { answer: meAnswer, buy, equip } = useMyCosmetics(authenticated);
	const catalog = catalogAnswer.status === "ready" ? catalogAnswer.data : null;
	const me = meAnswer.status === "ready" ? meAnswer.data : null;

	const [kind, setKind] = useState<CosmeticKind>(initialKind);
	const [hatFilter, setHatFilter] = useState<HatFilter>("all");
	// /locker?item=<id> opens with that item picked (a link from a reward).
	const [selectedId, setSelectedId] = useState<string | null>(() =>
		typeof window === "undefined"
			? null
			: new URLSearchParams(window.location.search).get("item")
	);
	const [hoveredId, setHoveredId] = useState<string | null>(null);
	const [busy, setBusy] = useState(false);
	const [note, setNote] = useState<string | null>(null);
	const gridRef = useRef<HTMLDivElement>(null);

	const owned = useMemo(() => new Set(me?.owned ?? []), [me]);
	const equipped: CosmeticLoadout = useMemo(() => {
		if (me) {
			return me.equipped;
		}
		return authenticated || !catalog ? {} : sampleLoadout(catalog);
	}, [authenticated, catalog, me]);

	const has = (item: CosmeticItem) =>
		item.source.kind === "free" || owned.has(item.id);

	const items = useMemo(() => {
		if (!catalog) {
			return [];
		}
		const rank = (item: CosmeticItem) =>
			item.source.kind === "free" || owned.has(item.id)
				? 0
				: item.source.kind === "metal"
					? 1
					: 2;
		return catalog
			.filter(
				(item) =>
					item.kind === kind &&
					(!hasClassFilter(kind) || fitsClass(item, hatFilter))
			)
			.map((item, index) => ({ index, item }))
			.sort(
				(a, b) =>
					rank(a.item) - rank(b.item) ||
					(priceOf(a.item) ?? 0) - (priceOf(b.item) ?? 0) ||
					a.index - b.index
			)
			.map((entry) => entry.item);
	}, [catalog, hatFilter, kind, owned]);

	const selected =
		items.find((item) => item.id === selectedId) ??
		items.find((item) => item.id === wornId(equipped, kind)) ??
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
		: SAMPLE_BASE;
	const previewLoadout: CosmeticLoadout =
		previewItem && isCosmeticSlot(previewItem.kind)
			? { ...equipped, [previewItem.kind]: previewItem.id }
			: equipped;
	const previewLook: CardLook = lookOf(base, previewLoadout, catalog ?? []);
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
			if (count) {
				count.total += 1;
				if (item.source.kind === "free" || owned.has(item.id)) {
					count.have += 1;
				}
			}
		}
		return result;
	}, [catalog, owned]);

	function pickKind(next: CosmeticKind) {
		setKind(next);
		setSelectedId(null);
		setHoveredId(null);
		setNote(null);
	}

	function select(item: CosmeticItem) {
		setSelectedId(item.id);
		setNote(null);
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
		const before = me.metalScrap;
		const ok = await buy(item.id);
		setBusy(false);
		if (ok) {
			playPurchaseFx({
				balance: Math.max(0, before - price),
				currency: "metal",
				detail: `${QUALITY_WORDS[item.quality]} ${KIND_ONE[item.kind].toLowerCase()}`,
				from: button,
				image: item.image ?? null,
				item: item.name,
				price,
				target: "loadout",
			});
			setNote(
				isCosmeticSlot(item.kind)
					? `${item.name} is yours. Equip it to wear it.`
					: `${item.name} is yours. It is gold in the server whenever you carry it.`
			);
		} else {
			failPurchaseFx(button);
			setNote("Mann Co. could not complete that order. No metal was spent.");
		}
	}

	async function doEquip(
		item: CosmeticItem,
		on: boolean,
		button: HTMLButtonElement
	) {
		// An Australium weapon has no slot: owning it is wearing it.
		if (busy || !isCosmeticSlot(item.kind)) {
			return;
		}
		setBusy(true);
		setNote(null);
		const ok = await equip(item.kind, on ? item.id : null);
		setBusy(false);
		if (ok) {
			setNote(on ? `Wearing ${item.name}.` : `${item.name} taken off.`);
		} else {
			failPurchaseFx(button);
			setNote("That did not save. Try again in a moment.");
		}
	}

	function playNoise(item: CosmeticItem) {
		if (item.sound && isSoundId(item.sound)) {
			playSound(item.sound);
		}
	}

	const metal = me?.metalScrap ?? 0;
	const kindHave = counts.get(kind) ?? { have: 0, total: 0 };

	return {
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
		items,
		kind,
		kindHave,
		me,
		meAnswer,
		metal,
		note,
		onGridKey,
		pickKind,
		playNoise,
		previewItem,
		previewing,
		previewLook,
		select,
		selected,
		setHatFilter,
		setHoveredId,
	};
}

export type LockerState = ReturnType<typeof useLocker>;
