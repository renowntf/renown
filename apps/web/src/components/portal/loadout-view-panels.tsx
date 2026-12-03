"use client";

// The Loadout's panels around the merc: the class name and nine class tiles
// across the top, the spell and class upgrades on the right, the Renown
// Locker's worn hat and paint, and the spell book underneath.

import type { PortalSnapshot } from "@renown/game-data";
import { SPELLS } from "@renown/game-data";
import Image from "next/image";

import type { CosmeticItem, CosmeticKind } from "../cosmetics/types";
import { QUALITY_INK } from "../cosmetics/types";
import { ClassLevelMark } from "./class-levels";
import { masteryOf } from "./class-mastery";
import { LastRunStrip, runWhen } from "./loadout-parts";
import type { ClassLastRun, LastRun } from "./loadout-upgrades";
import {
	LOADOUT_CLASSES,
	type LoadoutClass,
	type LoadoutClassEntry,
	quality,
	type TierCount,
} from "./loadout-view-data";
import { MasteryMark, TierPips } from "./loadout-view-marks";
import type { OpenLoadoutPage } from "./loadout-view-page";
import { CLASS_ICON_URLS, spellArt, tokenArt } from "./shared";

type Spell = (typeof SPELLS)[number];

/** Top: the class name and the nine class tiles. */
export function LoadoutHeader({
	authenticated,
	classIcon,
	merc,
	onSelect,
	selectedClass,
	snapshot,
}: {
	authenticated: boolean;
	classIcon: string;
	merc: LoadoutClassEntry;
	onSelect: (id: LoadoutClass) => void;
	selectedClass: LoadoutClass;
	snapshot: PortalSnapshot;
}) {
	return (
		<header className="ld-top">
			<div className="ld-title">
				<span className="ld-title__kicker">{merc.role}</span>
				<h2>{merc.label}</h2>
			</div>
			<div aria-label="Choose a class" className="ld-classes" role="tablist">
				{LOADOUT_CLASSES.map((entry, index) => (
					<button
						aria-label={entry.label}
						aria-selected={entry.id === selectedClass}
						className="ld-class"
						data-gap={index === 3 || index === 6}
						data-sound={`class-${entry.id}`}
						key={entry.id}
						onClick={() => onSelect(entry.id)}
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
						<ClassLevelMark authenticated={authenticated} classId={entry.id} />
					</button>
				))}
			</div>
		</header>
	);
}

/** Right column, top: the equipped spell and the class's upgrade tokens,
 * with the last run's Upgrade Station buys for the class. */
export function SpellAndClassStack({
	classBest,
	classCounts,
	equipped,
	lastRuns,
	merc,
	run,
}: {
	classBest: TierCount | null;
	classCounts: readonly TierCount[];
	equipped: Spell | undefined;
	lastRuns: LastRun | null;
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
						<span className="ld-tokens__tag">Renown</span>
						<small>{classBest ? `${classBest.label} tier` : "None yet"}</small>
						<TierPips counts={classCounts} />
					</span>
				</span>
				{run ? (
					<LastRunStrip buys={run.player} when={runWhen(run)} />
				) : lastRuns ? (
					<p className="ld-run ld-run--empty">No run as {merc.label} yet.</p>
				) : null}
			</li>
		</ul>
	);
}

const LOCKER_SLOTS = [
	{ kind: "hat", label: "Hat" },
	{ kind: "paint", label: "Paint" },
] as const;

/** Right column, bottom: the hat and paint worn from the Renown Locker, each
 * opening the Locker on its kind. */
export function LockerPanel({
	onOpen,
	wornItem,
}: {
	onOpen: OpenLoadoutPage;
	wornItem: (kind: CosmeticKind) => CosmeticItem | undefined;
}) {
	return (
		<section
			aria-label="Renown Locker"
			className="ld-panel"
			data-source="renown"
		>
			<header className="ld-panel__head">
				<span className="ld-panel__tag">Renown</span>
				<h3>Locker</h3>
			</header>
			<ul className="ld-rows">
				{LOCKER_SLOTS.map((slot) => {
					const worn = wornItem(slot.kind);
					return (
						<li
							className="ld-row ld-row--locker"
							data-empty={!worn}
							key={slot.kind}
							style={quality(worn ? QUALITY_INK[worn.quality] : undefined)}
						>
							<span aria-hidden="true" className="ld-row__art">
								{worn?.image ? (
									<Image
										alt=""
										height={96}
										src={worn.image}
										unoptimized
										width={96}
									/>
								) : worn?.kind === "paint" && worn.color ? (
									<span
										className="ld-row__can"
										style={{
											background:
												worn.color === "team"
													? "linear-gradient(135deg, #b8383b 50%, #5885a2 50%)"
													: worn.color,
										}}
									/>
								) : (
									<span className="ld-row__lock" />
								)}
							</span>
							<span className="ld-row__text">
								<b>{worn ? worn.name : `No ${slot.label.toLowerCase()}`}</b>
								<small>{slot.label}</small>
							</span>
							<button
								aria-label={`${slot.label}: open the Locker`}
								className="ld-row__open"
								data-sound="panel-open"
								onClick={() => onOpen("locker", slot.kind)}
								type="button"
							/>
						</li>
					);
				})}
			</ul>
		</section>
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
