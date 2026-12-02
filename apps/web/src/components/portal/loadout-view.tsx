"use client";

// Loadout, laid out like TF2's own class loadout screen: the class name and
// the nine class tiles across the top, the weapon slots down the left, the
// merc in 3D in the middle, and the spell and cosmetic slots down the right.
// A spell book like the backpack sits underneath.

import type {
	PortalSnapshot,
	TokenKind,
	TokenTier,
	WeaponSlot,
} from "@renown/game-data";
import { SPELLS, TOKEN_TIERS } from "@renown/game-data";
import Image from "next/image";
import type { CSSProperties } from "react";
import { useState } from "react";

import { ClassMasteryPanel, masteryOf } from "./class-mastery";
import type { TokenInventory } from "./items-view";
import { MercStage } from "./merc-stage";
import {
	AuthStrip,
	CLASS_ICON_URLS,
	formatNumber,
	SLOT_ICON_URLS,
	spellArt,
	tokenArt,
} from "./shared";

import "../../styles/loadout.css";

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

const LOADOUT_CLASSES: readonly {
	id: LoadoutClass;
	label: string;
	role: string;
}[] = [
	{ id: "scout", label: "Scout", role: "Offense" },
	{ id: "soldier", label: "Soldier", role: "Offense" },
	{ id: "pyro", label: "Pyro", role: "Offense" },
	{ id: "demoman", label: "Demoman", role: "Defense" },
	{ id: "heavy", label: "Heavy", role: "Defense" },
	{ id: "engineer", label: "Engineer", role: "Defense" },
	{ id: "medic", label: "Medic", role: "Support" },
	{ id: "sniper", label: "Sniper", role: "Support" },
	{ id: "spy", label: "Spy", role: "Support" },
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

/** The tokens held for one class or weapon slot, best tier first. */
function tokenCounts(
	inventory: TokenInventory,
	kind: TokenKind,
	identity: string
): { color: string; count: number; label: string; tier: TokenTier }[] {
	return TOKEN_TIERS.map((tier) => ({
		color: tier.color,
		count: inventory[`${kind}:${tier.id}:${identity}`] ?? 0,
		label: tier.label,
		tier: tier.id,
	}));
}

/** The highest tier held, which names the slot's quality like TF2 does. */
function bestTier(counts: ReturnType<typeof tokenCounts>) {
	return [...counts].reverse().find((entry) => entry.count > 0) ?? null;
}

function TierPips({ counts }: { counts: ReturnType<typeof tokenCounts> }) {
	return (
		<span className="ld-pips">
			{counts.map((entry) => (
				<span
					className="ld-pip"
					data-empty={entry.count === 0}
					key={entry.tier}
					style={{ "--tier": entry.color } as CSSProperties}
					title={`${entry.label}: ${entry.count}`}
				>
					{formatNumber(entry.count)}
				</span>
			))}
		</span>
	);
}

const RANK_NUMERALS = ["I", "II", "III", "IV", "V"] as const;

/** A class tile's mastery rank, in a corner tag; gold once mastered. */
function MasteryMark({ rank }: { rank: number }) {
	if (rank <= 0) {
		return null;
	}
	return (
		<span aria-hidden="true" className="ld-class__rank" data-master={rank >= 5}>
			{RANK_NUMERALS[Math.min(rank, 5) - 1]}
		</span>
	);
}

function quality(color: string | undefined): CSSProperties {
	return { "--quality": color ?? "var(--q-normal)" } as CSSProperties;
}

export function LoadoutView({
	authenticated,
	inventory,
	snapshot,
}: {
	authenticated: boolean;
	inventory: TokenInventory;
	snapshot: PortalSnapshot;
}) {
	const [selectedClass, setSelectedClass] = useState<LoadoutClass>("soldier");
	const merc =
		LOADOUT_CLASSES.find((entry) => entry.id === selectedClass) ??
		LOADOUT_CLASSES[0];
	if (!merc) {
		return null;
	}
	const classIcon = CLASS_ICON_URLS[merc.id] ?? "/assets/tf2/class-soldier.png";
	const classCounts = tokenCounts(inventory, "class", merc.id);
	const classBest = bestTier(classCounts);
	const equipped = SPELLS.find(
		(spell) => spell.id === snapshot.profile.equippedSpell
	);
	const ownedSpells = new Set(snapshot.profile.spellTokens);

	return (
		<div className="rn-view">
			{authenticated ? null : <AuthStrip what="see your loadout" />}

			<section
				aria-label="Class loadout"
				className="ld"
				data-testid="loadout-shell"
			>
				{/* ---------- Top: class name and the nine class tiles ---------- */}
				<header className="ld-top">
					<div className="ld-title">
						<span className="ld-title__kicker">Loadout · {merc.role}</span>
						<h2>{merc.label}</h2>
					</div>
					<div
						aria-label="Choose a class"
						className="ld-classes"
						role="tablist"
					>
						{LOADOUT_CLASSES.map((entry, index) => (
							<button
								aria-label={entry.label}
								aria-selected={entry.id === selectedClass}
								className="ld-class"
								data-gap={index === 3 || index === 6}
								data-sound={`class-${entry.id}`}
								key={entry.id}
								onClick={() => setSelectedClass(entry.id)}
								role="tab"
								title={entry.label}
								type="button"
							>
								<Image
									alt=""
									height={48}
									src={CLASS_ICON_URLS[entry.id] ?? classIcon}
									unoptimized
									width={48}
								/>
								<MasteryMark
									rank={masteryOf(snapshot, authenticated, entry.id).rank}
								/>
							</button>
						))}
					</div>
				</header>

				<div className="ld-body">
					{/* ---------- Left: the weapon slots ---------- */}
					<ul aria-label="Weapons" className="ld-col ld-col--left">
						{LOADOUT_SLOTS.map((slot) => {
							const counts = tokenCounts(inventory, "weapon", slot.id);
							const best = bestTier(counts);
							return (
								<li
									className="ld-item"
									key={slot.id}
									style={quality(best?.color)}
									title={`Robots drop ${slot.label.toLowerCase()} weapon tokens. 20 Freelance make a Mercenary, 10 Mercenary a Commando, 5 Commando an Elite. Each tier raises this weapon's Upgrade Station limits in game.`}
								>
									<span className="ld-item__slot">{slot.label}</span>
									<span className="ld-item__art">
										<Image
											alt=""
											height={84}
											src={SLOT_ICON_URLS[slot.id]}
											unoptimized
											width={84}
										/>
									</span>
									<span className="ld-item__text">
										<b>{WEAPON_NAMES[selectedClass][slot.id]}</b>
										<small>
											{best ? `${best.label} upgrades` : "Stock upgrades"}
										</small>
										<TierPips counts={counts} />
									</span>
								</li>
							);
						})}
					</ul>

					{/* ---------- Middle: the merc ---------- */}
					<div className="ld-stage">
						<span aria-hidden="true" className="ld-stage__glow" />
						<span aria-hidden="true" className="ld-stage__floor" />
						<MercStage
							classId={merc.id}
							fallbackSrc={classIcon}
							label={merc.label}
						/>
						<p className="ld-stage__hint">Drag to turn · click to spin</p>
					</div>

					{/* ---------- Right: spell, class upgrades, cosmetics ---------- */}
					<ul aria-label="Spell and cosmetics" className="ld-col ld-col--right">
						<li
							className="ld-item"
							data-empty={!equipped}
							style={quality(equipped ? "var(--q-unusual)" : undefined)}
							title={
								equipped
									? equipped.effect
									: "Pick up a spell book in a match to learn a spell, then equip it in game."
							}
						>
							<span className="ld-item__slot">Spell</span>
							<span className="ld-item__art">
								<Image
									alt=""
									height={84}
									src={spellArt(equipped?.id ?? "fireball")}
									unoptimized
									width={84}
								/>
							</span>
							<span className="ld-item__text">
								<b>{equipped ? equipped.label : "No spell"}</b>
								<small>
									{equipped ? "Equipped in game" : "Equip one in a match"}
								</small>
							</span>
						</li>
						<li
							className="ld-item"
							style={quality(classBest?.color)}
							title={`Robots drop ${merc.label} tokens. Each tier raises ${merc.label}'s class upgrade limits at the Upgrade Station.`}
						>
							<span className="ld-item__slot">Class upgrades</span>
							<span className="ld-item__art">
								<Image
									alt=""
									height={84}
									src={tokenArt(
										`class:${classBest?.tier ?? "freelance"}:${merc.id}`
									)}
									unoptimized
									width={84}
								/>
							</span>
							<span className="ld-item__text">
								<b>{merc.label} tokens</b>
								<small>
									{classBest ? `${classBest.label} tier` : "None yet"}
								</small>
								<TierPips counts={classCounts} />
							</span>
						</li>
						{["Cosmetic", "Cosmetic"].map((label, index) => (
							<li
								className="ld-item is-locked"
								// biome-ignore lint/suspicious/noArrayIndexKey: fixed slots
								key={index}
								title="Hats, paints and effects, earned with metal from play. Never sold."
							>
								<span className="ld-item__slot">{label}</span>
								<span
									aria-hidden="true"
									className="ld-item__art ld-item__lock"
								/>
								<span className="ld-item__text">
									<b>Empty</b>
									<small>Earned with metal · coming later</small>
								</span>
							</li>
						))}
					</ul>
				</div>

				{/* ---------- The class's mastery track ---------- */}
				<ClassMasteryPanel
					classId={merc.id}
					mastery={masteryOf(snapshot, authenticated, merc.id)}
				/>

				{/* ---------- Underneath: the spell book, like the backpack ---------- */}
				<section aria-labelledby="ld-book" className="ld-book">
					<h3 id="ld-book">
						Spell book
						<small>
							{ownedSpells.size} of {SPELLS.length} learned · one equipped at a
							time, in game
						</small>
					</h3>
					<ul>
						{SPELLS.map((spell) => {
							const owned = ownedSpells.has(spell.id);
							const on = spell.id === equipped?.id;
							return (
								<li
									className="ld-cell"
									data-on={on}
									data-owned={owned}
									key={spell.id}
									title={`${spell.label}: ${spell.effect}`}
								>
									<Image
										alt=""
										height={64}
										src={spellArt(spell.id)}
										unoptimized
										width={64}
									/>
									<span>{spell.label}</span>
									{on ? <i>Equipped</i> : null}
								</li>
							);
						})}
					</ul>
				</section>
			</section>
		</div>
	);
}
