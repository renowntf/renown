"use client";

// Loadout: pick a merc, see the three weapon slots, spend tokens on permanent
// Renown upgrades, and choose the one spell you carry.

import type {
	PortalSnapshot,
	SpellId,
	TokenKind,
	TokenRecipe,
	TokenTier,
	WeaponSlot,
} from "@renown/game-data";
import { SPELLS, TOKEN_RECIPES } from "@renown/game-data";
import Image from "next/image";
import { useState } from "react";
import { toast } from "sonner";

import type { TokenInventory } from "./items-view";
import {
	AuthStrip,
	Brief,
	CLASS_ICON_URLS,
	Coin,
	formatNumber,
	Rule,
	SLOT_ICON_URLS,
} from "./shared";

type LoadoutClass =
	| "demoman"
	| "engineer"
	| "heavy"
	| "medic"
	| "pyro"
	| "scout"
	| "sniper"
	| "soldier"
	| "spy";

const LOADOUT_CLASSES: readonly { id: LoadoutClass; label: string }[] = [
	{ id: "scout", label: "Scout" },
	{ id: "soldier", label: "Soldier" },
	{ id: "pyro", label: "Pyro" },
	{ id: "demoman", label: "Demoman" },
	{ id: "heavy", label: "Heavy" },
	{ id: "engineer", label: "Engineer" },
	{ id: "medic", label: "Medic" },
	{ id: "sniper", label: "Sniper" },
	{ id: "spy", label: "Spy" },
];

const LOADOUT_SLOTS: readonly { id: WeaponSlot; label: string }[] = [
	{ id: "primary", label: "Primary" },
	{ id: "secondary", label: "Secondary" },
	{ id: "melee", label: "Melee" },
];

const WEAPON_NAMES: Readonly<
	Record<LoadoutClass, Readonly<Record<WeaponSlot, string>>>
> = {
	demoman: {
		melee: "Bottle",
		primary: "Grenade Launcher",
		secondary: "Stickybomb Launcher",
	},
	engineer: { melee: "Wrench", primary: "Shotgun", secondary: "Pistol" },
	heavy: { melee: "Fists", primary: "Minigun", secondary: "Shotgun" },
	medic: { melee: "Bonesaw", primary: "Syringe Gun", secondary: "Medi Gun" },
	pyro: { melee: "Fire Axe", primary: "Flame Thrower", secondary: "Shotgun" },
	scout: { melee: "Bat", primary: "Scattergun", secondary: "Pistol" },
	sniper: { melee: "Kukri", primary: "Sniper Rifle", secondary: "SMG" },
	soldier: {
		melee: "Shovel",
		primary: "Rocket Launcher",
		secondary: "Shotgun",
	},
	spy: { melee: "Knife", primary: "Revolver", secondary: "Sapper" },
};

function tokenKey(kind: TokenKind, tier: TokenTier, identity: string): string {
	return `${kind}:${tier}:${identity.toLowerCase().replaceAll(" ", "-")}`;
}

function tokenIdentity(recipe: TokenRecipe): string {
	return recipe.kind === "class"
		? recipe.className
		: (recipe.slot ?? "primary");
}

function SpellPanel({ snapshot }: { snapshot: PortalSnapshot }) {
	const [equipped, setEquipped] = useState(snapshot.profile.equippedSpell);
	const owned = new Set(snapshot.profile.spellTokens);
	const current = SPELLS.find((spell) => spell.id === equipped);
	function equip(spellId: SpellId) {
		if (!owned.has(spellId)) {
			toast.error("Find that spell token in a run first");
			return;
		}
		setEquipped(spellId);
		toast.success(
			`Equipped ${SPELLS.find((spell) => spell.id === spellId)?.label ?? spellId}`
		);
	}
	return (
		<section>
			<Rule note={current ? `Equipped: ${current.label}` : "Nothing equipped"}>
				Spell slot
			</Rule>
			<p className="rn-lede sp-lede">
				Spell pickups are on in every map. Find spell tokens during a run, then
				carry one spell at a time.
			</p>
			<div className="sp-list">
				{SPELLS.map((spell) => {
					const isOwned = owned.has(spell.id);
					const isOn = spell.id === equipped;
					return (
						<button
							aria-pressed={isOn}
							className={`rn-row sp-choice ${isOn ? "is-on" : ""} ${isOwned ? "" : "is-locked"}`}
							key={spell.id}
							onClick={() => equip(spell.id)}
							type="button"
						>
							<Coin glyph={isOwned ? "check" : "lock"} />
							<span className="rn-row__name">
								{spell.label}
								<small>{spell.effect}</small>
							</span>
							<span className="rn-row__value">
								{isOn ? "Equipped" : isOwned ? "Owned" : "Locked"}
							</span>
						</button>
					);
				})}
			</div>
		</section>
	);
}

export function LoadoutView({
	authenticated,
	inventory,
	onInventoryChange,
	snapshot,
}: {
	authenticated: boolean;
	inventory: TokenInventory;
	onInventoryChange: (inventory: TokenInventory) => void;
	snapshot: PortalSnapshot;
}) {
	const [selectedClass, setSelectedClass] = useState<LoadoutClass>("soldier");
	const merc =
		LOADOUT_CLASSES.find((entry) => entry.id === selectedClass) ??
		LOADOUT_CLASSES[0];
	if (!merc) {
		return null;
	}
	const classToken: TokenRecipe = {
		className: merc.label,
		effect: `Extend ${merc.label} MvM class upgrades`,
		id: `${selectedClass}-class-token`,
		inputCount: 20,
		kind: "class",
		label: `${merc.label} class token`,
		slot: null,
		sourceTier: "freelance",
		targetTier: "mercenary",
		weaponName: `${merc.label} class upgrade`,
	};
	function craft(recipe: TokenRecipe) {
		const source = tokenKey(
			recipe.kind,
			recipe.sourceTier,
			tokenIdentity(recipe)
		);
		const target = tokenKey(
			recipe.kind,
			recipe.targetTier,
			tokenIdentity(recipe)
		);
		const available = inventory[source] ?? 0;
		if (available < recipe.inputCount) {
			toast.error(`You need ${recipe.inputCount} ${recipe.sourceTier} tokens`);
			return;
		}
		onInventoryChange({
			...inventory,
			[source]: available - recipe.inputCount,
			[target]: (inventory[target] ?? 0) + 1,
		});
		toast.success(`${recipe.label} upgraded to ${recipe.targetTier}`);
	}
	const classAvailable =
		inventory[
			tokenKey(classToken.kind, classToken.sourceTier, tokenIdentity(classToken))
		] ?? 0;
	const classIcon = CLASS_ICON_URLS[merc.id] ?? "/assets/tf2/class-soldier.png";

	return (
		<div className="rn-view">
			<Brief label="Active merc" value={merc.label}>
				Pick a merc, check the three weapon slots and spend tokens on Renown
				upgrades that stay for good. MvM cash still stays in the match.
			</Brief>
			{authenticated ? null : <AuthStrip what="save your loadout" />}

			<section
				aria-label="Class loadout"
				className="lo"
				data-testid="loadout-shell"
			>
				<div aria-label="Choose a class" className="rn-picks" role="tablist">
					{LOADOUT_CLASSES.map((entry) => (
						<button
							aria-selected={entry.id === selectedClass}
							className={entry.id === selectedClass ? "is-on" : ""}
							key={entry.id}
							onClick={() => setSelectedClass(entry.id)}
							role="tab"
							type="button"
						>
							<Image
								alt=""
								height={26}
								src={CLASS_ICON_URLS[entry.id] ?? classIcon}
								unoptimized
								width={26}
							/>
							{entry.label}
						</button>
					))}
				</div>

				<div className="lo-body">
					<div className="rn-paper lo-dossier">
						<span className="lo-dossier__art">
							<Image
								alt=""
								height={220}
								key={merc.id}
								src={classIcon}
								unoptimized
								width={220}
							/>
						</span>
						<p className="lo-dossier__label">Active merc</p>
						<h2>{merc.label}</h2>
						<div className="lo-dossier__token">
							<div>
								<b>Class token</b>
								<span>
									{classAvailable > 0
										? `${formatNumber(classAvailable)} ready. 20 Freelance tokens raise this class.`
										: "20 Freelance tokens raise this class."}
								</span>
							</div>
							<button
								className="rn-btn rn-btn--sm"
								disabled={classAvailable < classToken.inputCount}
								onClick={() => craft(classToken)}
								type="button"
							>
								Upgrade
							</button>
						</div>
					</div>

					<div className="lo-slots">
						{LOADOUT_SLOTS.map((slot) => {
							const recipe = TOKEN_RECIPES.find(
								(entry) =>
									entry.slot === slot.id &&
									entry.className.toLowerCase() === selectedClass
							);
							const available = recipe
								? (inventory[
										tokenKey(
											recipe.kind,
											recipe.sourceTier,
											tokenIdentity(recipe)
										)
									] ?? 0)
								: 0;
							return (
								<article className="rn-row lo-slot" key={slot.id}>
									<span className="lo-slot__art">
										<Image
											alt=""
											height={72}
											src={SLOT_ICON_URLS[slot.id]}
											unoptimized
											width={72}
										/>
									</span>
									<span className="rn-row__name">
										<small>{slot.label}</small>
										{WEAPON_NAMES[selectedClass][slot.id]}
									</span>
									<span className="rn-row__value">
										{available > 0 ? `${formatNumber(available)} ready` : "Stock"}
										<small>
											{recipe ? "Renown upgrade open" : "No upgrade yet"}
										</small>
									</span>
									{recipe ? (
										<button
											className="rn-btn rn-btn--sm"
											disabled={available < recipe.inputCount}
											onClick={() => craft(recipe)}
											type="button"
										>
											Upgrade
										</button>
									) : null}
								</article>
							);
						})}
						<p className="rn-panel lo-note">
							<b>Tokens are forever, cash is not.</b>A Renown token upgrades a
							slot for good. It never replaces the upgrades you buy at the
							station during a match.
						</p>
					</div>
				</div>
			</section>

			<SpellPanel snapshot={snapshot} />
		</div>
	);
}
