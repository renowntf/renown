"use client";

// The Loadout's panels around the merc: the class name and TF2's nine class
// portraits across the top, the Renown row under the merc (the spell, the
// class upgrades, the Locker's worn hat and paint), and the spell book.

import type { PortalSnapshot } from "@renown/game-data";
import { SPELLS } from "@renown/game-data";
import Image from "next/image";

import type { CosmeticItem, CosmeticKind } from "../cosmetics/types";
import { QUALITY_INK } from "../cosmetics/types";
import { ClassLevelMark } from "./class-levels";
import { masteryOf } from "./class-mastery";
import { LastRunStrip, runWhen, TitleMark } from "./loadout-parts";
import type { ClassLastRun } from "./loadout-upgrades";
import {
	classPortrait,
	LOADOUT_CLASSES,
	type LoadoutClass,
	type LoadoutClassEntry,
	quality,
	type TierCount,
} from "./loadout-view-data";
import { MasteryMark, TierPips } from "./loadout-view-marks";
import type { OpenLoadoutPage } from "./loadout-view-page";
import { spellArt, tokenArt } from "./shared";

import "../../styles/mastery.css";

type Spell = (typeof SPELLS)[number];

/** Top: the class name and the nine class portraits. */
export function LoadoutHeader({
	authenticated,
	merc,
	onSelect,
	selectedClass,
	snapshot,
}: {
	authenticated: boolean;
	merc: LoadoutClassEntry;
	onSelect: (id: LoadoutClass) => void;
	selectedClass: LoadoutClass;
	snapshot: PortalSnapshot;
}) {
	return (
		<header className="ld-top">
			<div className="ld-title">
				<TitleMark />
				<h2>{merc.label}</h2>
				<span className="ld-title__kicker">{merc.role}</span>
			</div>
			<div aria-label="Choose a class" className="ld-classes" role="tablist">
				{LOADOUT_CLASSES.map((entry, index) => {
					const { rank } = masteryOf(snapshot, authenticated, entry.id);
					return (
						<button
							aria-label={entry.label}
							aria-selected={entry.id === selectedClass}
							className="ld-class"
							data-gap={index === 3 || index === 6}
							data-sound={`class-${entry.id}`}
							key={entry.id}
							onClick={() => onSelect(entry.id)}
							role="tab"
							type="button"
						>
							<Image
								alt=""
								height={194}
								src={classPortrait(entry.id)}
								unoptimized
								width={128}
							/>
							<ClassLevelMark
								authenticated={authenticated}
								classId={entry.id}
								rank={rank}
							>
								<MasteryMark rank={rank} />
							</ClassLevelMark>
							<span aria-hidden="true" className="ld-class__name">
								{entry.label}
							</span>
						</button>
					);
				})}
			</div>
		</header>
	);
}

/** The Renown row, first half: the equipped spell and the class's upgrade
 * tokens, with the last run's Upgrade Station buys for the class. */
export function SpellAndClassStack({
	classBest,
	classCounts,
	equipped,
	merc,
	run,
}: {
	classBest: TierCount | null;
	classCounts: readonly TierCount[];
	equipped: Spell | undefined;
	merc: LoadoutClassEntry;
	run: ClassLastRun | undefined;
}) {
	return (
		<ul aria-label="Spell and class upgrades" className="ld-stack">
			<li
				className="ld-item"
				data-empty={!equipped}
				style={quality(equipped ? "var(--q-unusual)" : undefined)}
				title={
					equipped
						? equipped.effect
						: "Buy a spell with Australium bars in !spells in game, then equip it there."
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
				</span>
			</li>
			<li className="ld-item" style={quality(classBest?.color)}>
				<span className="ld-item__slot">Class upgrades</span>
				<span className="ld-item__art">
					<Image
						alt=""
						height={84}
						src={tokenArt(`class:${classBest?.tier ?? "freelance"}:${merc.id}`)}
						unoptimized
						width={84}
					/>
				</span>
				<span
					className="ld-item__text"
					title={`Robots drop ${merc.label} tokens. Each tier raises ${merc.label}'s class upgrade limits (health, speed, resistances) at the Upgrade Station.`}
				>
					<b>{merc.label} tokens</b>
					<span className="ld-tokens">
						<small>{classBest ? `${classBest.label} tier` : "None yet"}</small>
						<TierPips counts={classCounts} />
					</span>
				</span>
				{/* The class's last run; nothing before its first one. */}
				{run ? <LastRunStrip buys={run.player} when={runWhen(run)} /> : null}
			</li>
		</ul>
	);
}

const LOCKER_SLOTS = [
	{ kind: "hat", label: "Hat" },
	{ kind: "paint", label: "Paint" },
] as const;

/** The Renown row, second half: the Renown hat and paint worn, each tile
 * opening its shelf of the Loadout. An empty slot is a bare tile, as in
 * TF2. */
export function LockerPanel({
	onOpen,
	wornItem,
}: {
	onOpen: OpenLoadoutPage;
	wornItem: (kind: CosmeticKind) => CosmeticItem | undefined;
}) {
	return (
		<ul aria-label="Renown cosmetics" className="ld-stack">
			{LOCKER_SLOTS.map((slot) => {
				const worn = wornItem(slot.kind);
				return (
					<li
						className="ld-item ld-item--locker"
						data-empty={!worn}
						key={slot.kind}
						style={quality(worn ? QUALITY_INK[worn.quality] : undefined)}
					>
						<span className="ld-item__slot">{slot.label}</span>
						<span aria-hidden="true" className="ld-item__art">
							{worn?.image ? (
								<Image
									alt=""
									height={128}
									src={worn.image}
									unoptimized
									width={128}
								/>
							) : null}
							{!worn?.image && worn?.kind === "paint" && worn.color ? (
								<span
									className="ld-item__paint"
									style={{
										background:
											worn.color === "team"
												? "linear-gradient(135deg, #b8383b 50%, #5885a2 50%)"
												: worn.color2
													? `linear-gradient(135deg, ${worn.color} 50%, ${worn.color2} 50%)`
													: worn.color,
									}}
								/>
							) : null}
						</span>
						<span className="ld-item__text">
							<b>{worn ? worn.name : `No ${slot.label.toLowerCase()}`}</b>
						</span>
						<button
							aria-label={`${slot.label}: open the ${slot.label} shelf`}
							className="ld-item__open"
							data-sound="panel-open"
							onClick={() => onOpen(slot.kind)}
							type="button"
						/>
					</li>
				);
			})}
		</ul>
	);
}

/** Underneath: the spell book, like the backpack. */
export function SpellBook({
	equipped,
	ownedSpells,
}: {
	equipped: Spell | undefined;
	ownedSpells: ReadonlySet<string>;
}) {
	return (
		<section aria-labelledby="ld-book" className="ld-book">
			<h3 id="ld-book">
				Spell book
				<small>
					{ownedSpells.size} of {SPELLS.length} learned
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
	);
}
