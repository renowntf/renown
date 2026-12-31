"use client";

// The sheet of a weapon box's Renown finishes, opened from its button
// (loadout-finishes.tsx) in the Store's sheet (store-dialog.tsx): each
// Australium weapon the merc owns for the box, to wear or take off. Every one
// is its own switch, because a merc can carry another weapon of the slot
// tomorrow. A sheen in the sheen slot goes on every weapon at once; the sheet
// also puts an owned one on this weapon alone (loadout-sheen-picker.tsx), and
// leads to the sheen shelf.

import { useState } from "react";

import type { CosmeticItem } from "../cosmetics/types";
import type { WeaponFinish } from "./loadout-finishes-rules";
import type { WeaponBox } from "./loadout-rules";
import { SheenPicker } from "./loadout-sheen-picker";
import { type SheenBox, sheenName } from "./loadout-sheen-rules";
import { ItemArt } from "./locker-view-art";
import { StoreActs, StoreClose, StoreDialog } from "./store-dialog";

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
							? "Each one is gold when you carry a copy that can turn gold. A war-painted one keeps its paint. It is a look only."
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
