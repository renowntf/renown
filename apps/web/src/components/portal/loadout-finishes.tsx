"use client";

// The Renown finishes of the Loadout's weapon boxes. A box whose class and
// slot the merc owns an Australium weapon for gets a button; it opens the
// Store's sheet (store-dialog.tsx) with each of those weapons, to wear or
// take off. Every one is its own switch, because a merc can carry another
// weapon of the slot tomorrow. A sheen goes on every weapon at once, so the
// sheet names the one worn and leads to its shelf.

import { useState } from "react";

import { type CosmeticItem, wornId } from "../cosmetics/types";
import { useCosmeticCatalog, useMyCosmetics } from "../cosmetics/use-cosmetics";
import {
	finishesFor,
	finishWord,
	type WeaponFinish,
} from "./loadout-finishes-rules";
import type { WeaponBox } from "./loadout-rules";
import type { LoadoutClass } from "./loadout-view-data";
import { ItemArt } from "./locker-view-art";
import { StoreActs, StoreClose, StoreDialog } from "./store-dialog";

const NONE: readonly WeaponFinish[] = [];

/** The finishes owned for a box, and the box whose sheet is open. */
export function useWeaponFinishes(
	authenticated: boolean,
	classId: LoadoutClass
) {
	const catalogAnswer = useCosmeticCatalog();
	const { answer, wear } = useMyCosmetics(authenticated);
	const [openBox, setOpenBox] = useState<WeaponBox | null>(null);
	const catalog = catalogAnswer.status === "ready" ? catalogAnswer.data : null;
	const me = answer.status === "ready" ? answer.data : null;
	const sheenId = me ? wornId(me.equipped, "sheen") : undefined;
	return {
		finishes: (box: WeaponBox) =>
			catalog && me ? finishesFor(catalog, me, classId, box) : NONE,
		openBox,
		setOpenBox,
		sheen: catalog?.find((item) => item.id === sheenId),
		wear,
	};
}

/** A box's button; nothing when the merc owns no finish for it. */
export function FinishButton({
	box,
	finishes,
	onOpen,
}: {
	box: WeaponBox;
	finishes: readonly WeaponFinish[];
	onOpen: (box: WeaponBox) => void;
}) {
	if (finishes.length === 0) {
		return null;
	}
	const word = finishWord(finishes);
	return (
		<button
			aria-haspopup="dialog"
			aria-label={`${word}. Pick the Renown finish of your ${box.label.toLowerCase()} weapon`}
			className="ld-item__finish"
			data-on={finishes.some((finish) => finish.worn)}
			data-sound="panel-open"
			onClick={() => onOpen(box)}
			type="button"
		>
			{word}
		</button>
	);
}

/** One Australium weapon in the sheet: what it is, which copies stay plain,
 * and its switch. */
function FinishRow({
	busy,
	finish: { item, worn },
	onWear,
}: {
	busy: boolean;
	finish: WeaponFinish;
	onWear: (item: CosmeticItem, worn: boolean) => void;
}) {
	return (
		<li className="ld-finish">
			<span className="ld-finish__art">
				<ItemArt item={item} />
			</span>
			<span className="ld-finish__text">
				<b>{item.name}</b>
				<small>{worn ? "On" : "Off: your TF2 item as it is"}</small>
				{item.limit ? (
					<small className="ld-finish__limit">{item.limit}</small>
				) : null}
			</span>
			<button
				aria-label={`${worn ? "Unequip" : "Equip"} ${item.name}`}
				className={worn ? "mc-btn" : "mc-btn mc-btn--go"}
				data-sound={worn ? "item-drop" : "item-pick"}
				disabled={busy}
				onClick={() => onWear(item, !worn)}
				type="button"
			>
				{worn ? "Unequip" : "Equip"}
			</button>
		</li>
	);
}

/** The sheet of one box's finishes. */
export function FinishDialog({
	box,
	classLabel,
	finishes,
	onClose,
	onOpenSheens,
	sheen,
	wear,
}: {
	box: WeaponBox;
	classLabel: string;
	finishes: readonly WeaponFinish[];
	onClose: () => void;
	onOpenSheens: () => void;
	/** The sheen worn now, on every weapon. */
	sheen: CosmeticItem | undefined;
	wear: (itemId: string, worn: boolean) => Promise<boolean>;
}) {
	const [busy, setBusy] = useState(false);
	const [note, setNote] = useState<string | null>(null);
	const title = `${classLabel} ${box.label.toLowerCase()} finishes`;

	async function onWear(item: CosmeticItem, worn: boolean) {
		setBusy(true);
		setNote(null);
		const ok = await wear(item.id, worn);
		setBusy(false);
		if (ok) {
			setNote(
				worn
					? `${item.name} is on. It shows from your next spawn.`
					: `${item.name} is off. Your TF2 item is back at your next spawn.`
			);
		} else {
			setNote("That did not save. Try again in a moment.");
		}
	}

	const acts = (
		<div className="mc-cart__acts">
			<button
				className="mc-btn mc-btn--quiet"
				onClick={onOpenSheens}
				type="button"
			>
				Sheens
			</button>
			<StoreClose className="mc-btn">Done</StoreClose>
		</div>
	);
	return (
		<StoreDialog acts={acts} label={title} onClose={onClose}>
			<div className="mc-cart" data-testid="loadout-finishes">
				<h2>{title}</h2>
				{/* What the last press did takes this line's place, so it is in
				    view in a phone's drawer too. */}
				<p aria-live="polite" className="mc-cart__line" role="status">
					{note ??
						"Each one is gold when you carry that weapon in a match. It is a look only."}
				</p>
				<ul className="ld-finishes">
					{finishes.map((finish) => (
						<FinishRow
							busy={busy}
							finish={finish}
							key={finish.item.id}
							onWear={onWear}
						/>
					))}
				</ul>
				<p className="mc-cart__line">
					{sheen
						? `On every weapon: ${sheen.name}.`
						: "No sheen on your weapons."}
				</p>
				<StoreActs>{acts}</StoreActs>
			</div>
		</StoreDialog>
	);
}
