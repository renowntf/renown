"use client";

// Classes and weapons: one row per class with its level, time played and
// the stats that matter for it, sortable, and each row opens to that
// class's weapons with their levels, rings and counts. Every class and
// weapon links to its level board while that board has rows. On Stats for
// the signed-in merc and on a merc's public page. A board (board-gate.tsx):
// left out while the API has no levels answer or the merc has played no
// class (a levels answer lists all nine; only the played ones are rows).

import type {
	ClassLevelEntry,
	LevelsAnswer,
	WeaponLevelEntry,
} from "@renown/game-data";
import {
	classesWithPlay,
	levelClassLabel,
	weaponById,
} from "@renown/game-data";
import Image from "next/image";
import { type MouseEvent, type ReactNode, useState } from "react";

import { Board, useWayIn } from "../board-gate";
import { levelBoardHref, levelBoardRoute } from "../level-boards-view";
import {
	CLASS_SORTS,
	type ClassSort,
	classRing,
	formatCount,
	formatPlayTime,
	mainStats,
	ringLabel,
	type StatCell,
	sortClasses,
	strangeWeaponName,
	totalSeconds,
	weaponCountCells,
} from "../levels-view";
import { scrollScreenTop } from "../shell/scroll";
import { useLevelsLoad, usePlayerLevels } from "../use-levels";
import { LevelBadge, LevelBar } from "./class-levels";
import { AuthStrip, CLASS_ICON_URLS, formatNumber, Rule } from "./shared";

import "../../styles/class-levels.css";
import "../../styles/classes-and-weapons.css";
import "../../styles/level-boards.css";

/**
 * A link to a level board. On Records it opens the board in place; elsewhere
 * it is a plain link to the leaderboards on Records. Nothing while the board has no rows.
 */
function BoardLink({
	children,
	className = "lb-link",
	href,
	label,
}: {
	children?: ReactNode;
	className?: string;
	href: string;
	label: string;
}) {
	const shown = useWayIn(href);
	function open(event: MouseEvent<HTMLAnchorElement>) {
		if (
			!window.location.pathname.startsWith("/records") ||
			event.metaKey ||
			event.ctrlKey ||
			event.shiftKey
		) {
			return;
		}
		event.preventDefault();
		window.history.pushState(null, "", href);
		window.dispatchEvent(new PopStateEvent("popstate"));
		scrollScreenTop(true);
	}
	if (!shown) {
		return null;
	}
	return (
		<a
			aria-label={label}
			className={className}
			href={href}
			onClick={open}
			title={label}
		>
			{children ?? (
				<>
					<svg aria-hidden="true" viewBox="0 0 16 16">
						<path d="M6 2h4v13H6zM1 7h4v8H1zm10 3h4v5h-4z" />
					</svg>
					Board
				</>
			)}
		</a>
	);
}

function Stats({ cells }: { cells: readonly StatCell[] }) {
	return (
		<dl className="ml-stats">
			{cells.map((cell) => (
				<div data-zero={cell.value === 0} key={cell.counter}>
					<dt>{cell.label}</dt>
					<dd title={formatNumber(cell.value)}>{formatCount(cell.value)}</dd>
				</div>
			))}
		</dl>
	);
}

function levelLine(bar: ClassLevelEntry | WeaponLevelEntry): string {
	return bar.maxed
		? `${formatNumber(bar.totalXp)} XP · top level`
		: `${formatNumber(bar.xpIntoLevel)} / ${formatNumber(bar.xpForLevel)} XP`;
}

function WeaponLine({
	classId,
	entry,
}: {
	classId: ClassLevelEntry["classId"];
	entry: WeaponLevelEntry;
}) {
	const weapon = weaponById(entry.id);
	const ring = ringLabel(entry.ring);
	return (
		<li className="ml-weapon" data-ring={entry.ring}>
			<span aria-hidden="true" className="ml-weapon__icon">
				{weapon ? (
					<Image
						alt=""
						height={128}
						src={weapon.icon}
						unoptimized
						width={128}
					/>
				) : null}
			</span>
			<span className="ml-weapon__name">
				<b>{strangeWeaponName(entry)}</b>
				<small>
					{[ring, `${formatNumber(entry.strangeCount)} counted`]
						.filter(Boolean)
						.join(" · ")}
				</small>
			</span>
			<span className="ml-weapon__level">
				<LevelBadge level={entry.level} ring={entry.ring} />
				<span>
					<LevelBar bar={entry} />
					<small>{levelLine(entry)}</small>
				</span>
			</span>
			<Stats cells={weaponCountCells(entry.counts, classId)} />
			<BoardLink
				href={levelBoardHref(levelBoardRoute("weapon", classId, entry.id))}
				label={`${weapon?.name ?? entry.id} level board`}
			/>
		</li>
	);
}

function ClassRow({
	entry,
	onToggle,
	open,
}: {
	entry: ClassLevelEntry;
	onToggle: () => void;
	open: boolean;
}) {
	const label = levelClassLabel(entry.classId);
	const drawer = `ml-weapons-${entry.classId}`;
	return (
		<li className="ml-class" data-maxed={entry.maxed} data-open={open}>
			<div className="ml-class__top">
				<button
					aria-controls={drawer}
					aria-expanded={open}
					aria-label={`${label}, level ${entry.level}. ${open ? "Hide" : "Show"} weapons`}
					className="ml-class__face"
					onClick={onToggle}
					type="button"
				>
					<span className="ml-class__who">
						<Image
							alt=""
							height={48}
							src={CLASS_ICON_URLS[entry.classId] ?? ""}
							unoptimized
							width={48}
						/>
						<b>{label}</b>
					</span>
					<span className="ml-class__level">
						<LevelBadge
							level={entry.level}
							ring={classRing(entry.level)}
							size="lg"
						/>
						<span>
							<LevelBar bar={entry} gold />
							<small>{levelLine(entry)}</small>
						</span>
					</span>
					{/* Played by XP alone (an older sync): the cell is blank. */}
					<span className="ml-class__time">
						{entry.seconds > 0 ? (
							<>
								<small>Played</small>
								<b>{formatPlayTime(entry.seconds)}</b>
							</>
						) : null}
					</span>
					<Stats cells={mainStats(entry)} />
					<span aria-hidden="true" className="ml-class__chev" />
				</button>
				<BoardLink
					href={levelBoardHref(levelBoardRoute("class", entry.classId))}
					label={`${label} level board`}
				/>
			</div>
			{open ? (
				<div className="ml-class__more" id={drawer}>
					<p className="ml-class__boards">
						<span>{label} weapons</span>
						<BoardLink
							className="lb-link ml-class__qm"
							href={levelBoardHref(
								levelBoardRoute("quartermaster", entry.classId)
							)}
							label={`${label} Quartermaster board`}
						>
							{label} Quartermaster board
						</BoardLink>
					</p>
					{entry.weapons.length > 0 ? (
						<ul className="ml-weapons">
							{entry.weapons.map((weapon) => (
								<WeaponLine
									classId={entry.classId}
									entry={weapon}
									key={weapon.id}
								/>
							))}
						</ul>
					) : null}
				</div>
			) : null}
		</li>
	);
}

/** The table itself, for any merc's answer. */
export function ClassesAndWeapons({
	answer,
	owner,
}: {
	answer: LevelsAnswer;
	/** "Your" or the merc's name, for the screen reader label. */
	owner?: string;
}) {
	const [sort, setSort] = useState<ClassSort>("level");
	const [open, setOpen] = useState<string | null>(null);
	// The classes the merc has played: one with no XP and no time is no row.
	const rows = sortClasses(classesWithPlay(answer.classes), sort);
	return (
		<section
			aria-label={
				owner ? `${owner} classes and weapons` : "Classes and weapons"
			}
			className="ml-section"
		>
			<Rule
				note={
					totalSeconds(answer) > 0
						? `${formatPlayTime(totalSeconds(answer))} played`
						: undefined
				}
			>
				Classes and weapons
			</Rule>
			{/* biome-ignore lint/a11y/useSemanticElements: a fieldset cannot be a flex row of chips */}
			<div
				aria-label="Sort classes by"
				className="rn-picks ml-sort"
				role="group"
			>
				{CLASS_SORTS.map((entry) => (
					<button
						aria-pressed={sort === entry.id}
						className={sort === entry.id ? "is-on" : ""}
						key={entry.id}
						onClick={() => setSort(entry.id)}
						type="button"
					>
						{entry.label}
					</button>
				))}
			</div>
			<div aria-hidden="true" className="ml-head">
				<span>Class</span>
				<span>Level</span>
				<span>Play time</span>
				<span>Main stats</span>
			</div>
			<ol className="ml-classes">
				{rows.map((entry) => (
					<ClassRow
						entry={entry}
						key={entry.classId}
						onToggle={() =>
							setOpen((current) =>
								current === entry.classId ? null : entry.classId
							)
						}
						open={open === entry.classId}
					/>
				))}
			</ol>
		</section>
	);
}

/** On Stats: the signed-in merc's classes and weapons. */
export function MyClassesAndWeapons({
	authenticated,
}: {
	authenticated: boolean;
}) {
	const { answer } = useLevelsLoad(authenticated);
	if (!authenticated) {
		return <AuthStrip what="see your classes and weapons" />;
	}
	return (
		<Board kind="levels" rows={classesWithPlay(answer?.classes)}>
			{answer ? <ClassesAndWeapons answer={answer} owner="Your" /> : null}
		</Board>
	);
}

/** On a merc's public page. */
export function PlayerClassesAndWeapons({
	displayName,
	steamId,
}: {
	displayName: string;
	steamId: string;
}) {
	const answer = usePlayerLevels(steamId);
	return (
		<Board kind="levels" rows={classesWithPlay(answer?.classes)}>
			{answer ? (
				<ClassesAndWeapons answer={answer} owner={`${displayName}'s`} />
			) : null}
		</Board>
	);
}
