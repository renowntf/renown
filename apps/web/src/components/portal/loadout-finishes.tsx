"use client";

// The Renown finishes of the Loadout's weapon boxes. A box whose class and
// slot the merc owns an Australium weapon for gets a button; it opens the
// Store's sheet (store-dialog.tsx) with each of those weapons, to wear or
// take off. Every one is its own switch, because a merc can carry another
// weapon of the slot tomorrow. A sheen in the sheen slot goes on every weapon
// at once; the sheet also puts an owned one on this weapon alone
// (loadout-sheen-picker.tsx), and leads to the sheen shelf.

import { dressSheens, type TfClassLoadout } from "@renown/game-data";
import { useState } from "react";

import { type CosmeticItem, wornId } from "../cosmetics/types";
import { useCosmeticCatalog, useMyCosmetics } from "../cosmetics/use-cosmetics";
import { useOneSheet } from "../use-one-sheet";
import {
	finishesFor,
	finishWord,
	type WeaponFinish,
} from "./loadout-finishes-rules";
import type { WeaponBox } from "./loadout-rules";
import { SheenPicker } from "./loadout-sheen-picker";
import {
	type SheenBox,
	sheenBoxFor,
	sheenName,
	sheenWord,
} from "./loadout-sheen-rules";
import type { LoadoutClass } from "./loadout-view-data";
import { ItemArt } from "./locker-view-art";
import { StoreActs, StoreClose, StoreDialog } from "./store-dialog";

const NONE: readonly WeaponFinish[] = [];

/** The finishes owned for a box, and the box whose sheet is open. `worn` is
 * what the class has equipped in TF2, null while that is not known. */
export function useWeaponFinishes(
	authenticated: boolean,
	classId: LoadoutClass,
	worn: TfClassLoadout | null
) {
	const catalogAnswer = useCosmeticCatalog();
	const { answer, setSheen, wear } = useMyCosmetics(authenticated);
	const boxes = useOneSheet<WeaponBox>();
	const catalog = catalogAnswer.status === "ready" ? catalogAnswer.data : null;
	const me = answer.status === "ready" ? answer.data : null;
	const sheenId = me ? wornId(me.equipped, "sheen") : undefined;
	return {
		...boxes,
		/** The class's items with the merc's Renown sheens on, for the merc in
		 * 3D. The boxes keep the TF2 items as they are. */
		dress: (items: TfClassLoadout): TfClassLoadout =>
			me
				? dressSheens(classId, items, {
						sheen: sheenId,
						weaponSheens: me.weaponSheens,
					})
				: items,
		finishes: (box: WeaponBox) =>
			catalog && me ? finishesFor(catalog, me, classId, box) : NONE,
		setSheen,
		sheen: catalog?.find((item) => item.id === sheenId),
		sheenBox: (box: WeaponBox) =>
			catalog && me ? sheenBoxFor(catalog, me, classId, box, worn) : null,
		wear,
	};
}

/** A box's button; nothing when the merc owns no finish and no sheen for it.
 * It says whether the gold is on, or without a gold weapon the sheen. */
export function FinishButton({
	box,
	finishes,
	onOpen,
	sheen,
	sheenBox,
}: {
	box: WeaponBox;
	finishes: readonly WeaponFinish[];
	onOpen: (box: WeaponBox) => void;
	/** The sheen worn on every weapon. */
	sheen: CosmeticItem | undefined;
	sheenBox: SheenBox | null;
}) {
	const gold = finishes.length > 0;
	if (!(gold || sheenBox)) {
		return null;
	}
	const sheenOn = Boolean(sheenBox?.picked ?? sheen);
	const word = gold ? finishWord(finishes) : sheenWord(sheenOn);
	return (
		<button
			aria-haspopup="dialog"
			aria-label={`${word}. Pick the Renown finish of your ${box.label.toLowerCase()} weapon`}
			className="ld-item__finish"
			data-finish={gold ? "gold" : "sheen"}
			data-on={gold ? finishes.some((finish) => finish.worn) : sheenOn}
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
	setSheen,
	sheen,
	sheenBox,
	wear,
}: {
	box: WeaponBox;
	classLabel: string;
	finishes: readonly WeaponFinish[];
	onClose: () => void;
	onOpenSheens: () => void;
	setSheen: (weapon: string, itemId: string | null) => Promise<boolean>;
	/** The sheen worn now, on every weapon. */
	sheen: CosmeticItem | undefined;
	/** The sheens this box's weapon can wear; null when it can wear none. */
	sheenBox: SheenBox | null;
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

	async function onSheen(item: CosmeticItem | null) {
		if (!sheenBox) {
			return;
		}
		setBusy(true);
		setNote(null);
		const { id, name } = sheenBox.weapon;
		const ok = await setSheen(id, item?.id ?? null);
		setBusy(false);
		if (!ok) {
			setNote("That did not save. Try again in a moment.");
		} else if (item) {
			setNote(
				`${sheenName(item)} is on your ${name}. It shows from your next spawn.`
			);
		} else {
			setNote(`Your ${name} follows your other weapons again.`);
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
						(finishes.length > 0
							? "Each one is gold when you carry that weapon in a match. It is a look only."
							: "The sheen shows on this weapon in a match. It is a look only.")}
				</p>
				{finishes.length > 0 ? (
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
				) : null}
				{sheenBox ? (
					<SheenPicker
						box={sheenBox}
						busy={busy}
						onPick={onSheen}
						slot={sheen}
					/>
				) : (
					<p className="mc-cart__line">
						{sheen
							? `On every weapon: ${sheen.name}.`
							: "No sheen on your weapons."}
					</p>
				)}
				<StoreActs>{acts}</StoreActs>
			</div>
		</StoreDialog>
	);
}
