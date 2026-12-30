// The Loadout's rules, with no React: which weapon boxes a class has, the
// item each box shows (the real TF2 one, or TF2's stock), the last run's
// Upgrade Station buys for a box, and when that run was.

import type {
	TfClassId,
	TfClassLoadout,
	TfPosition,
	TfWornItem,
	WeaponSlot,
} from "@renown/game-data";
import { TF_QUALITIES } from "@renown/game-data";
import {
	type ClassCatalog,
	tfIconUrl,
	wornEntry,
} from "@/lib/tf-stage-renown/catalog";
import { siteNow } from "../site-clock";
import { type ItemFact, itemFacts } from "./loadout-item-facts";
import {
	type ClassLastRun,
	UPGRADE_ICON_URL,
	type UpgradeBuy,
	type UpgradeSlot,
} from "./loadout-upgrades";
import type { PaintKits } from "./use-paint-kits";
import { tfItemTitle } from "./use-tf-loadout";

// ---------- Weapon boxes ----------

/** One weapon box of a class: the TF2 loadout position it shows, and the
 * Renown weapon tokens that raise its Upgrade Station limits. */
export interface WeaponBox {
	/** The slot's name on the box, as TF2's loadout screen names it. */
	label: string;
	/** The stock item when the catalog has no stock entry for the slot. */
	stockDefindex?: number;
	/** A backpack icon to use when the catalog's own is not converted. */
	stockIcon?: string;
	/** TF2's stock item, by name, before the catalog is in. */
	stockName: string;
	/** The TF2 loadout position, as Steam and the catalog name it. */
	tf: UpgradeSlot;
	/** Renown's token slot for it: the weapon's in-game slot. Null: none. */
	token: WeaponSlot | null;
}

const STOCK_NAMES: Readonly<
	Record<TfClassId, readonly [string, string, string]>
> = {
	demoman: ["Grenade Launcher", "Stickybomb Launcher", "Bottle"],
	engineer: ["Shotgun", "Pistol", "Wrench"],
	heavy: ["Minigun", "Shotgun", "Fists"],
	medic: ["Syringe Gun", "Medi Gun", "Bonesaw"],
	pyro: ["Flame Thrower", "Shotgun", "Fire Axe"],
	scout: ["Scattergun", "Pistol", "Bat"],
	sniper: ["Sniper Rifle", "SMG", "Kukri"],
	soldier: ["Rocket Launcher", "Shotgun", "Shovel"],
	spy: ["Revolver", "Sapper", "Knife"],
};

/**
 * The weapon boxes of a class, in TF2's order. Spy has no primary: TF2 puts
 * the revolver in Secondary and the sapper in Building, while in game they
 * sit in weapon slots 1 and 2, which is what Renown's primary and secondary
 * tokens follow. Engineer's Construction PDA gets a box for its building
 * upgrades; Renown has no PDA tokens.
 */
export function weaponBoxesFor(classId: TfClassId): WeaponBox[] {
	const [primary, secondary, melee] = STOCK_NAMES[classId];
	if (classId === "spy") {
		return [
			{
				label: "Secondary",
				stockName: primary,
				tf: "secondary",
				token: "primary",
			},
			{
				label: "Sapper",
				stockDefindex: 735,
				stockIcon: `${UPGRADE_ICON_URL}/w_sapper.webp`,
				stockName: secondary,
				tf: "building",
				token: "secondary",
			},
			{ label: "Melee", stockName: melee, tf: "melee", token: "melee" },
		];
	}
	const boxes: WeaponBox[] = [
		{ label: "Primary", stockName: primary, tf: "primary", token: "primary" },
		{
			label: "Secondary",
			stockName: secondary,
			tf: "secondary",
			token: "secondary",
		},
		{ label: "Melee", stockName: melee, tf: "melee", token: "melee" },
	];
	if (classId === "engineer") {
		boxes.push({
			label: "PDA",
			stockDefindex: 25,
			stockIcon: `${UPGRADE_ICON_URL}/w_builder.webp`,
			stockName: "Construction PDA",
			tf: "pda",
			token: null,
		});
	}
	return boxes;
}

export const STOCK_QUALITY = TF_QUALITIES[0]?.color ?? "#b2b2b2";

/** The letters in a name's longest word. A narrow tile sizes its type by
 * this, so a long word (Construction, Phlogistinator) stays in one piece. */
export function longestWord(name: string): number {
	return Math.max(...name.split(/[\s-]+/).map((word) => word.length));
}

/** What one weapon box shows. */
export interface BoxItem {
	color: string;
	/** What its item card says under the name; none for TF2's stock. */
	facts: ItemFact[];
	/** Shown if the icon fails to load. */
	fallbackIcon: string | undefined;
	icon: string | undefined;
	name: string;
	/** True for the player's own item; false for TF2's stock. */
	real: boolean;
}

/** The worn item for a box: by the catalog's slot for it when the catalog is
 * in (so a revolver is found wherever Steam put it), else by position. */
function wornFor(
	catalog: ClassCatalog | null,
	worn: TfClassLoadout | null,
	position: TfPosition
): TfWornItem | undefined {
	if (!worn) {
		return;
	}
	if (catalog) {
		const bySlot = worn.find(
			(item) => catalog.items[String(item.defindex)]?.s === position
		);
		if (bySlot) {
			return bySlot;
		}
	}
	return worn.find((item) => item.position === position);
}

/**
 * The item a weapon box shows: the player's own when they wear one, else
 * TF2's stock item with its real backpack icon and name. Never a token icon.
 * A decorated weapon is named with its war paint once paintKits is in.
 */
export function boxItem(
	box: WeaponBox,
	catalog: ClassCatalog | null,
	worn: TfClassLoadout | null,
	paintKits?: PaintKits
): BoxItem {
	const item = wornFor(catalog, worn, box.tf);
	const entry = item && catalog ? wornEntry(catalog, item) : undefined;
	if (item && entry) {
		return {
			color: TF_QUALITIES[item.quality]?.color ?? STOCK_QUALITY,
			facts: itemFacts(item, {
				baseTitle: item.customName
					? tfItemTitle(entry.n, { ...item, customName: undefined }, paintKits)
					: undefined,
				itemName: entry.n,
				paintKits,
			}),
			fallbackIcon: box.stockIcon,
			icon: tfIconUrl(entry.i) ?? box.stockIcon,
			name: tfItemTitle(entry.n, item, paintKits),
			real: true,
		};
	}
	const defindex = box.stockDefindex ?? catalog?.stock[box.tf];
	const stock =
		defindex === undefined ? undefined : catalog?.items[String(defindex)];
	return {
		color: STOCK_QUALITY,
		facts: [],
		fallbackIcon: undefined,
		// The sapper's and the PDA's icons ship with the upgrade icons.
		icon: box.stockIcon ?? tfIconUrl(stock?.i),
		name: stock?.n ?? box.stockName,
		real: false,
	};
}

// ---------- The last run ----------

/**
 * The last run's buys for a box. The proposed shape keys them by TF2
 * loadout position; a Spy answer keyed by in-game weapon slot instead
 * (primary = revolver, secondary = sapper) is read too.
 */
export function boxBuys(
	classId: TfClassId,
	run: ClassLastRun,
	box: WeaponBox
): UpgradeBuy[] {
	const { weapons } = run;
	if (classId === "spy" && weapons.primary && !weapons.building) {
		const byGameSlot: Partial<Record<UpgradeSlot, UpgradeBuy[]>> = {
			building: weapons.secondary,
			melee: weapons.melee,
			secondary: weapons.primary,
		};
		return byGameSlot[box.tf] ?? [];
	}
	return weapons[box.tf] ?? [];
}

/** How long ago, in TF2's plain words. */
export function agoText(iso: string, now = siteNow()): string {
	const minutes = Math.max(0, Math.round((now - Date.parse(iso)) / 60_000));
	if (!Number.isFinite(minutes) || minutes < 1) {
		return "just now";
	}
	if (minutes < 60) {
		return `${minutes} min ago`;
	}
	const hours = Math.round(minutes / 60);
	return hours < 24 ? `${hours} h ago` : `${Math.round(hours / 24)} d ago`;
}

/** "Mannworks (Advanced), 2 d ago", from what the run says. */
export function runWhen(run: ClassLastRun): string {
	const ago = run.at ? agoText(run.at) : "";
	return [run.mission, ago].filter(Boolean).join(", ");
}
