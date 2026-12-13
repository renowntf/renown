"use client";

// The hats and miscs a merc wears in TF2, on the Loadout and the public
// loadout: each a tile with its backpack icon, quality colour, paint and
// unusual effect.

import type { TfClassLoadout, TfPosition, TfWornItem } from "@renown/game-data";
import { TF_QUALITIES, tfPaintCss } from "@renown/game-data";
import type { CSSProperties, ReactNode } from "react";
import { useEffect, useState } from "react";

import type { SteamFeature } from "@/lib/steam-required";
import {
	type CatalogEntry,
	type ClassCatalog,
	TF_ASSET_URL,
	tfIconUrl,
	wornEntry,
} from "@/lib/tf-stage-renown/catalog";

import { LinkSteamPanel } from "../link-steam-panel";

import { ItemCard } from "./loadout-item-card";
import { itemFacts } from "./loadout-item-facts";
import { PAINT_NAMES } from "./loadout-paint-names";
import { longestWord, STOCK_QUALITY } from "./loadout-rules";
import { TfIcon } from "./loadout-tf-icon";
import { tfItemTitle } from "./use-tf-loadout";

let effectNames: Promise<Record<string, string>> | null = null;

/** TF2's unusual effect names (the catalog's effects.json), fetched once. */
function useEffectNames(): Record<string, string> {
	const [names, setNames] = useState<Record<string, string>>({});
	useEffect(() => {
		let live = true;
		effectNames ??= fetch(`${TF_ASSET_URL}/effects.json`)
			.then((answer) => (answer.ok ? answer.json() : {}))
			.catch(() => {
				effectNames = null;
				return {};
			}) as Promise<Record<string, string>>;
		effectNames.then((value) => live && setNames(value));
		return () => {
			live = false;
		};
	}, []);
	return names;
}

const COSMETIC_POSITIONS: readonly TfPosition[] = ["head", "misc", "misc2"];

function paintSwatch(item: TfWornItem): string | undefined {
	if (item.paint === undefined) {
		return;
	}
	const red = tfPaintCss(item.paint);
	return item.paintBlu === undefined
		? red
		: `linear-gradient(135deg, ${red} 50%, ${tfPaintCss(item.paintBlu)} 50%)`;
}

/** The item's name, its defindex before the catalog knows it, or a wait. */
function itemName(
	catalog: ClassCatalog | null,
	entry: CatalogEntry | undefined,
	item: TfWornItem
): string {
	if (entry) {
		return tfItemTitle(entry.n, item);
	}
	return catalog ? `Item ${item.defindex}` : "Reading...";
}

/** One hat or misc, as a tile of TF2's loadout: the backpack icon big in
 * the middle with its paint in the corner, the name in the quality colour,
 * then its paint and unusual effect. */
function WornTile({
	catalog,
	effects,
	item,
}: {
	catalog: ClassCatalog | null;
	effects: Record<string, string>;
	item: TfWornItem;
}) {
	const entry = catalog ? wornEntry(catalog, item) : undefined;
	const quality = TF_QUALITIES[item.quality];
	const paint = paintSwatch(item);
	const paintName =
		item.paint === undefined ? undefined : PAINT_NAMES[item.paint];
	const effect =
		item.effect === undefined
			? undefined
			: (effects[String(item.effect)] ?? `Effect ${item.effect}`);
	const name = itemName(catalog, entry, item);
	const facts = itemFacts(item, {
		baseTitle:
			item.customName && entry
				? tfItemTitle(entry.n, { ...item, customName: undefined })
				: undefined,
		effect,
		itemName: entry?.n,
		paintName:
			item.paint === undefined
				? undefined
				: (paintName ?? tfPaintCss(item.paint)),
	});
	return (
		<li
			className="ld-item ld-item--worn"
			style={
				{
					"--ld-word": longestWord(name),
					"--quality": quality?.color ?? STOCK_QUALITY,
				} as CSSProperties
			}
		>
			<span className="ld-item__slot">Cosmetic</span>
			<span className="ld-item__art">
				<TfIcon size={128} src={tfIconUrl(entry?.i)} />
				{paint ? (
					<span
						aria-hidden="true"
						className="ld-item__dab"
						style={{ background: paint }}
					/>
				) : null}
			</span>
			<span className="ld-item__text">
				<b className="ld-item__name">{name}</b>
				{effect ? (
					<small className="ld-item__effect">Unusual: {effect}</small>
				) : null}
				{paint ? (
					<small>Painted {paintName ?? tfPaintCss(item.paint ?? 0)}</small>
				) : null}
			</span>
			<ItemCard facts={facts} name={name} real={true} />
		</li>
	);
}

/** Why the panel has no hats to list, in the panel's own words. */
export type TfCosmeticsNote =
	| { kind: "items" }
	| { feature: SteamFeature; kind: "steam" }
	| { kind: "message"; text: string; tone?: "warn" };

/**
 * The hats and miscs a merc wears in TF2: a column of tiles like the weapons'
 * across the merc. With none to show, a panel tagged "TF2" says why.
 */
export function TfCosmeticsPanel({
	catalog,
	classLabel,
	note,
	worn,
}: {
	catalog: ClassCatalog | null;
	classLabel: string;
	note: TfCosmeticsNote;
	worn: TfClassLoadout | null;
}) {
	const effects = useEffectNames();
	const items = COSMETIC_POSITIONS.flatMap((position) => {
		const item = worn?.find((entry) => entry.position === position);
		return item ? [item] : [];
	});
	if (note.kind === "items" && items.length > 0) {
		return (
			<ul aria-label="Worn in TF2" className="ld-wear">
				{items.map((item) => (
					<WornTile
						catalog={catalog}
						effects={effects}
						item={item}
						key={item.position}
					/>
				))}
			</ul>
		);
	}
	let body: ReactNode;
	if (note.kind === "steam") {
		body = <LinkSteamPanel feature={note.feature} />;
	} else if (note.kind === "message") {
		body = (
			<p className="ld-panel__note" data-tone={note.tone}>
				{note.text}
			</p>
		);
	} else {
		body = (
			<p className="ld-panel__note">
				No cosmetics equipped on {classLabel} in TF2.
			</p>
		);
	}
	return (
		<section aria-label="Worn in TF2" className="ld-panel" data-source="tf2">
			<header className="ld-panel__head">
				<span className="ld-panel__tag">TF2</span>
				<h3>Worn in TF2</h3>
			</header>
			{body}
		</section>
	);
}
