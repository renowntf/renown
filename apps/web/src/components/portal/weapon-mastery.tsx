"use client";

// Weapon mastery: five ranks per TF2 weapon, on top of class mastery. The
// Loadout lists the selected class's weapons by slot, Contracts shows the
// open steps closest to done, and a merc's public page shows their best
// weapons. Each weapon wears its Strange rank in its name, and a mastered
// one sits in an Australium frame. Without an answer from the API Contracts
// offers another try; the other sections hide.

import type { MasteryClassId, Tf2Weapon } from "@renown/game-data";
import {
	CLASS_MASTERY,
	quartermasterTitle,
	WEAPON_RANKS,
	WEAPONS,
	weaponMasterTitle,
	weaponMasteryDefinition,
} from "@renown/game-data";
import Image from "next/image";
import { type ReactNode, useState } from "react";
import { createPortal } from "react-dom";
import { useBoardShown } from "../board-gate";
import { ClassMark } from "../class-mark";

import { useLevels } from "../use-levels";
import { useWeaponMastery, useWeaponMasteryTries } from "../use-weapon-mastery";
import {
	closestSteps,
	isMastered,
	masteredCount,
	nextStep,
	quartermasterOf,
	slotGroups,
	standingOf,
	strangeName,
	TOP_RANK,
	topWeapons,
	type WeaponMasteryAnswer,
	type WeaponStanding,
	wideTitles,
} from "../weapon-mastery-view";
import { WeaponLevelTag } from "./class-levels";
import { EmptyState, formatNumber, Meter, Rule } from "./shared";
import { tipStyle, useSlotTip } from "./slot-tip";

import "../../styles/mastery.css";
import "../../styles/weapon-mastery.css";

function classLabel(classId: MasteryClassId): string {
	return CLASS_MASTERY.find((entry) => entry.id === classId)?.label ?? classId;
}

function rankLine(rank: number): string {
	const entry = WEAPON_RANKS[rank - 1];
	return entry ? `Rank ${entry.numeral} · ${entry.name}` : "Unranked";
}

// ---------- Small parts ----------

/** The weapon's backpack icon; gold Australium frame at Rank V. */
function WeaponIcon({
	master,
	size = "md",
	weapon,
}: {
	master: boolean;
	size?: "lg" | "md" | "sm";
	weapon: Tf2Weapon;
}) {
	return (
		<span
			aria-hidden="true"
			className="wm-icon"
			data-master={master}
			data-size={size}
		>
			<Image alt="" height={128} src={weapon.icon} unoptimized width={128} />
		</span>
	);
}

/** Five rank pips; the last one is the Australium one. */
function RankPips({ rank }: { rank: number }) {
	return (
		<span
			aria-label={`${rankLine(rank)}, ${rank} of ${TOP_RANK}`}
			className="wm-pips"
			role="img"
		>
			{WEAPON_RANKS.map((entry, index) => (
				<i
					data-last={index === TOP_RANK - 1}
					data-on={index < rank}
					key={entry.numeral}
				/>
			))}
		</span>
	);
}

/** The name, as TF2 colours it: Strange orange once counted, else Unique. */
function WeaponName({
	standing,
	weapon,
}: {
	standing: WeaponStanding;
	weapon: Tf2Weapon;
}) {
	return (
		<b className="wm-name" data-strange={standing.seen}>
			{strangeName(weapon, standing)}
		</b>
	);
}

/** TF2's attribute lines and description: blue up, red down, white neutral. */
function ItemLines({ weapon }: { weapon: Tf2Weapon }) {
	if (weapon.lines.length === 0 && !weapon.description) {
		return null;
	}
	return (
		<div className="wm-lines">
			{weapon.lines.map((line, index) => (
				// biome-ignore lint/suspicious/noArrayIndexKey: fixed item lines
				<p data-tone={line.tone} key={index}>
					{line.text}
				</p>
			))}
			{weapon.description ? (
				<p className="wm-lines__desc" data-tone="neutral">
					{weapon.description}
				</p>
			) : null}
		</div>
	);
}

/** The five ranks' steps, done ones ticked. */
function RankSteps({
	standing,
	weapon,
}: {
	standing: WeaponStanding;
	weapon: Tf2Weapon;
}) {
	const definition = weaponMasteryDefinition(weapon.id);
	if (!definition) {
		return null;
	}
	return (
		<ol className="wm-steps">
			{definition.steps.map((step, index) => {
				const entry = WEAPON_RANKS[index];
				let state = "locked";
				if (index < standing.rank) {
					state = "done";
				} else if (index === standing.rank) {
					state = "current";
				}
				return (
					<li
						data-last={index === TOP_RANK - 1}
						data-state={state}
						key={entry?.numeral}
					>
						<span className="wm-steps__numeral">{entry?.numeral}</span>
						<span className="wm-steps__task">{step.task}</span>
						<em>
							{state === "done"
								? "Done"
								: `+${formatNumber(entry?.xp ?? 0)} XP`}
						</em>
					</li>
				);
			})}
		</ol>
	);
}

/** The next step and how far along it is, or the Master title at Rank V. */
function StepLine({
	standing,
	weapon,
}: {
	standing: WeaponStanding;
	weapon: Tf2Weapon;
}) {
	const step = nextStep(weapon, standing);
	if (!step) {
		return <span className="wm-title">{weaponMasterTitle(weapon)}</span>;
	}
	const goal = standing.goal || step.goal;
	return (
		<span className="wm-task">
			<span>{step.task}</span>
			<Meter max={goal} value={Math.min(standing.progress, goal)} />
			<small>
				{formatNumber(Math.min(standing.progress, goal))} / {formatNumber(goal)}
			</small>
		</span>
	);
}

// ---------- Loadout ----------

function WeaponRow({
	level,
	onTip,
	onUntip,
	open,
	onToggle,
	standing,
	weapon,
}: {
	/** The weapon's level and ring, next to its Strange name. */
	level?: ReactNode;
	onTip: (cell: HTMLElement) => void;
	onToggle: () => void;
	onUntip: () => void;
	open: boolean;
	standing: WeaponStanding;
	weapon: Tf2Weapon;
}) {
	const master = isMastered(standing);
	const drawer = `wm-more-${weapon.id}`;
	return (
		<li className="wm-row" data-master={master} data-open={open}>
			<button
				aria-controls={drawer}
				aria-expanded={open}
				className="wm-row__face"
				onClick={onToggle}
				onPointerEnter={(event) => {
					if (event.pointerType === "mouse" && !open) {
						onTip(event.currentTarget);
					}
				}}
				onPointerLeave={onUntip}
				type="button"
			>
				<WeaponIcon master={master} weapon={weapon} />
				<span className="wm-row__text">
					<span className="ml-nameline">
						<WeaponName standing={standing} weapon={weapon} />
						{level}
					</span>
					<RankPips rank={standing.rank} />
					<StepLine standing={standing} weapon={weapon} />
				</span>
			</button>
			{open ? (
				<div className="wm-row__more" id={drawer}>
					<ItemLines weapon={weapon} />
					<RankSteps standing={standing} weapon={weapon} />
				</div>
			) : null}
		</li>
	);
}

/** The selected class's weapons on the Loadout, by slot. */
export function WeaponMasteryPanel({
	authenticated,
	classId,
}: {
	authenticated: boolean;
	classId: MasteryClassId;
}) {
	const answer = useWeaponMastery(authenticated);
	const [open, setOpen] = useState<string | null>(null);
	const { hide, show, tip } = useSlotTip(240);
	const levels = useLevels(authenticated);
	if (!answer) {
		return null;
	}
	const label = classLabel(classId);
	const quartermaster = quartermasterOf(answer, classId);
	const done = quartermaster.mastered >= quartermaster.total;
	const tipped = tip
		? WEAPONS.find((weapon) => weapon.id === tip.id)
		: undefined;
	const tippedStanding = tipped ? standingOf(answer, tipped) : null;
	return (
		<section aria-label={`${label} weapon mastery`} className="wm-panel">
			<header className="wm-panel__head">
				<h3>Weapon mastery</h3>
				<div className="wm-qm" data-done={done}>
					<b>{quartermasterTitle(label)}</b>
					<Meter
						gold
						max={quartermaster.total}
						thin
						value={quartermaster.mastered}
					/>
					<small>
						{quartermaster.mastered} of {quartermaster.total} mastered
					</small>
				</div>
			</header>
			<div className="wm-slots">
				{slotGroups(classId).map((group) => (
					<section className="wm-slot" key={group.slot}>
						<h4>{group.label}</h4>
						<ul>
							{group.weapons.map((weapon) => (
								<WeaponRow
									key={weapon.id}
									level={
										<WeaponLevelTag
											answer={levels}
											classId={classId}
											weaponId={weapon.id}
										/>
									}
									onTip={(cell) => show(weapon.id, cell)}
									onToggle={() => {
										hide();
										setOpen((current) =>
											current === weapon.id ? null : weapon.id
										);
									}}
									onUntip={hide}
									open={open === weapon.id}
									standing={standingOf(answer, weapon)}
									weapon={weapon}
								/>
							))}
						</ul>
					</section>
				))}
			</div>
			{tip && tipped && tippedStanding
				? createPortal(
						<div
							className="wm-tip"
							key={tipped.id}
							role="tooltip"
							style={tipStyle(tip)}
						>
							<WeaponName standing={tippedStanding} weapon={tipped} />
							<span className="wm-tip__rank">
								{rankLine(tippedStanding.rank)}
							</span>
							<ItemLines weapon={tipped} />
						</div>,
						document.body
					)
				: null}
		</section>
	);
}

// ---------- Contracts ----------

/** The open weapon steps closest to done, with a class filter. */
export function WeaponMasteryBoard({
	authenticated,
}: {
	authenticated: boolean;
}) {
	const { answer, done, retry } = useWeaponMasteryTries(authenticated);
	const [classId, setClassId] = useState<MasteryClassId | null>(null);
	if (!answer) {
		return authenticated && done ? (
			<section aria-label="Weapon mastery" className="cm-board wm-board">
				<Rule>Weapon mastery</Rule>
				<EmptyState title="Could not load weapon mastery">
					<button className="rn-btn rn-btn--sm" onClick={retry} type="button">
						Try again
					</button>
				</EmptyState>
			</section>
		) : null;
	}
	const steps = closestSteps(answer, classId);
	return (
		<section aria-label="Weapon mastery" className="cm-board wm-board">
			<Rule note={`${masteredCount(answer)} of ${WEAPONS.length} mastered`}>
				Weapon mastery
			</Rule>
			{/* biome-ignore lint/a11y/useSemanticElements: a fieldset cannot be a flex row of chips */}
			<div aria-label="Weapons of" className="rn-picks wm-picks" role="group">
				<button
					aria-pressed={classId === null}
					className={classId === null ? "is-on" : ""}
					onClick={() => setClassId(null)}
					type="button"
				>
					All
				</button>
				{CLASS_MASTERY.map((entry) => (
					<button
						aria-label={entry.label}
						aria-pressed={classId === entry.id}
						className={classId === entry.id ? "is-on" : ""}
						key={entry.id}
						onClick={() => setClassId(entry.id)}
						title={entry.label}
						type="button"
					>
						<ClassMark classId={entry.id} named seat="tile" size={32} />
						<span className="wm-picks__label">{entry.label}</span>
					</button>
				))}
			</div>
			<ul className="cm-grid">
				{steps.map(({ standing, step, weapon }) => {
					const goal = standing.goal || step.goal;
					return (
						<li key={weapon.id}>
							<div className="cm-card wm-card">
								<WeaponIcon master={false} size="sm" weapon={weapon} />
								<span className="cm-card__text">
									<small className="wm-card__name" data-strange={standing.seen}>
										{strangeName(weapon, standing)}
									</small>
									<b>{step.task}</b>
									<span className="cm-card__meter">
										<Meter
											max={goal}
											value={Math.min(standing.progress, goal)}
										/>
										<small>
											Rank {WEAPON_RANKS[standing.rank]?.numeral}:{" "}
											{formatNumber(Math.min(standing.progress, goal))} /{" "}
											{formatNumber(goal)}
										</small>
									</span>
								</span>
							</div>
						</li>
					);
				})}
			</ul>
		</section>
	);
}

// ---------- Public page ----------

/** A merc's highest-ranked weapons and their titles, on their page. */
export function WeaponMasteryShelf({
	answer,
}: {
	answer: WeaponMasteryAnswer | null;
}) {
	const top = topWeapons(answer);
	// A board (board-gate.tsx): no weapon on record, no shelf.
	const shown = useBoardShown("weapons", top);
	if (!(answer && shown)) {
		return null;
	}
	const titles = wideTitles(answer.titles);
	return (
		<section aria-label="Weapon mastery" className="wm-shelf">
			<Rule note={`${masteredCount(answer)} of ${WEAPONS.length} mastered`}>
				Weapon mastery
			</Rule>
			{titles.length > 0 ? (
				<ul className="wm-plaques">
					{titles.map((title) => (
						<li key={title}>{title}</li>
					))}
				</ul>
			) : null}
			<ul className="wm-shelf__grid">
				{top.map(({ standing, weapon }) => {
					const master = isMastered(standing);
					return (
						<li className="wm-item" data-master={master} key={weapon.id}>
							<WeaponIcon master={master} size="lg" weapon={weapon} />
							<WeaponName standing={standing} weapon={weapon} />
							<RankPips rank={standing.rank} />
							<small className={master ? "wm-title" : "wm-item__rank"}>
								{master ? weaponMasterTitle(weapon) : rankLine(standing.rank)}
							</small>
						</li>
					);
				})}
			</ul>
		</section>
	);
}
