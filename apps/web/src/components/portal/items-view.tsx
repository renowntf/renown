"use client";

// Items: the backpack. A grid of cells like TF2's own, and a card for the
// item you picked.

import type { PortalSnapshot } from "@renown/game-data";
import { SPELLS } from "@renown/game-data";
import Image from "next/image";
import { useState } from "react";

import {
	AuthStrip,
	Brief,
	CLASS_ICON_URLS,
	SLOT_ICON_URLS,
	SPELLBOOK_IMAGE_URL,
} from "./shared";

export type TokenInventory = Record<string, number>;

type ItemFilter = "all" | "badges" | "spells" | "tokens";

interface BackpackItem {
	detail: string;
	id: string;
	image: string;
	kind: Exclude<ItemFilter, "all">;
	label: string;
	quality: string;
}

const FILTERS: readonly { id: ItemFilter; label: string }[] = [
	{ id: "all", label: "All items" },
	{ id: "badges", label: "Badges" },
	{ id: "spells", label: "Spells" },
	{ id: "tokens", label: "Tokens" },
];

const BACKPACK_CELLS = 18;

function tokenImage(key: string): string {
	if (key.includes("primary")) {
		return SLOT_ICON_URLS.primary;
	}
	if (key.includes("secondary")) {
		return SLOT_ICON_URLS.secondary;
	}
	if (key.includes("melee")) {
		return SLOT_ICON_URLS.melee;
	}
	return CLASS_ICON_URLS.soldier ?? "/assets/tf2/class-soldier.png";
}

export function ItemsView({
	authenticated,
	inventory,
	snapshot,
}: {
	authenticated: boolean;
	inventory: TokenInventory;
	snapshot: PortalSnapshot;
}) {
	const [filter, setFilter] = useState<ItemFilter>("all");
	const [query, setQuery] = useState("");
	const [selectedId, setSelectedId] = useState<string | null>(null);
	const items: readonly BackpackItem[] = [
		...snapshot.profile.badges.map((badge, index) => ({
			detail: "A badge you earned. It shows on your profile.",
			id: `badge-${badge}`,
			image: `/assets/tf2/casual-tier${Math.min(8, index + 2)}.png`,
			kind: "badges" as const,
			label: badge,
			quality: "Badge",
		})),
		...snapshot.profile.spellTokens.flatMap((spellId) => {
			const spell = SPELLS.find((entry) => entry.id === spellId);
			return spell
				? [
						{
							detail: spell.effect,
							id: `spell-${spell.id}`,
							image: SPELLBOOK_IMAGE_URL,
							kind: "spells" as const,
							label: spell.label,
							quality: "Spell token",
						},
					]
				: [];
		}),
		...snapshot.profile.ownedSpellItems.flatMap((itemId) => {
			const item = snapshot.spellShop.find((entry) => entry.id === itemId);
			return item
				? [
						{
							detail: item.description,
							id: `weapon-spell-${item.id}`,
							image: SPELLBOOK_IMAGE_URL,
							kind: "spells" as const,
							label: item.label,
							quality: "Weapon spell",
						},
					]
				: [];
		}),
		...Object.entries(inventory).flatMap(([key, count]) => {
			if (count <= 0) {
				return [];
			}
			const identity = key.split(":").at(-1) ?? "class";
			const tier = key.split(":")[1] ?? "freelance";
			return [
				{
					detail: `${count} token${count === 1 ? "" : "s"} ready to use in Loadout.`,
					id: `token-${key}`,
					image: tokenImage(key),
					kind: "tokens" as const,
					label: `${identity.replaceAll("-", " ")} token`,
					quality: tier,
				},
			];
		}),
	];
	const search = query.trim().toLowerCase();
	const visible = items.filter(
		(item) =>
			(filter === "all" || item.kind === filter) &&
			(!search ||
				item.label.toLowerCase().includes(search) ||
				item.detail.toLowerCase().includes(search))
	);
	const selected = visible.find((item) => item.id === selectedId) ?? visible[0];
	const emptyCells = Math.max(0, BACKPACK_CELLS - visible.length);

	return (
		<div className="rn-view">
			<Brief
				label="Backpack"
				value={
					items.length > 0
						? `${items.length} item${items.length === 1 ? "" : "s"}`
						: "Empty"
				}
			>
				Everything you have earned: badges, spell tokens and the tokens that
				upgrade your weapons. Click an item to read what it does.
			</Brief>
			{authenticated ? null : <AuthStrip what="open your backpack" />}

			<section aria-label="Backpack" className="bp" data-testid="inventory-shell">
				<div className="bp-bar">
					<div aria-label="Item filters" className="rn-picks" role="tablist">
						{FILTERS.map((entry) => (
							<button
								aria-selected={entry.id === filter}
								className={entry.id === filter ? "is-on" : ""}
								key={entry.id}
								onClick={() => setFilter(entry.id)}
								role="tab"
								type="button"
							>
								{entry.label}
							</button>
						))}
					</div>
					<input
						aria-label="Search your items"
						autoComplete="off"
						className="rn-input"
						id="inventory-search"
						name="inventory-search"
						onChange={(event) => setQuery(event.target.value)}
						placeholder="Search items"
						type="search"
						value={query}
					/>
				</div>

				<div className="bp-body">
					<div className="rn-panel bp-grid">
						{visible.map((item) => (
							<button
								aria-pressed={item.id === selected?.id}
								className={`bp-cell bp-cell--${item.kind} ${item.id === selected?.id ? "is-on" : ""}`}
								key={item.id}
								onClick={() => setSelectedId(item.id)}
								type="button"
							>
								<Image
									alt=""
									height={72}
									src={item.image}
									unoptimized
									width={72}
								/>
								<span>{item.label}</span>
							</button>
						))}
						{Array.from({ length: emptyCells }).map((_, index) => (
							<span
								aria-hidden="true"
								className="bp-cell is-empty"
								key={`empty-${index}`}
							/>
						))}
					</div>

					<aside aria-label="Item details" className="rn-paper bp-inspect">
						{selected ? (
							<>
								<span className="bp-inspect__art">
									<Image
										alt=""
										height={170}
										src={selected.image}
										unoptimized
										width={170}
									/>
								</span>
								<p className={`bp-inspect__quality bp-inspect__quality--${selected.kind}`}>
									{selected.quality}
								</p>
								<h2>{selected.label}</h2>
								<p>{selected.detail}</p>
								<span className="rn-stamp">Owned</span>
							</>
						) : (
							<>
								<h2>Nothing here yet</h2>
								<p>
									{items.length > 0
										? "No item matches that search."
										: "Finish a run and what you earn lands in this backpack."}
								</p>
							</>
						)}
					</aside>
				</div>
			</section>
		</div>
	);
}
