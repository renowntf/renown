"use client";

// Contracts: filter and sort the Mission contracts, pick one from the list,
// read its objective and pay on the sheet, and follow the season contracts
// under it.

import type { PortalSnapshot } from "@renown/game-data";
import {
	bountiesOfMission,
	findMapById,
	MVM_ROBOTS,
	robotsOfMission,
} from "@renown/game-data";
import type { Route } from "next";
import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import {
	DIFFICULTY_LABELS,
	mapHeroImage,
	objectiveLine,
	playerFacing,
	rewardLine,
} from "../playlist-data";
import { useRobotLog } from "../use-robot-log";
import { ClassMasteryBoard } from "./class-mastery";
import { MercStage } from "./merc-stage";
import {
	ROBOT_KIND_LABELS,
	RobotDossier,
	type RobotFile,
	robotIcon,
	robotModel,
} from "./robot-dossier";
import {
	AuthStrip,
	EmptyState,
	formatNumber,
	Meter,
	RewardIcon,
	Rule,
	SlipPay,
} from "./shared";

type Mission = PortalSnapshot["missionCatalog"][number];
type SeasonContract = PortalSnapshot["seasonContracts"][number];
type Status = "all" | "open" | "done";
type MissionSort =
	| "map"
	| "easy"
	| "hard"
	| "long"
	| "short"
	| "name"
	| "progress";
type SeasonSort = "board" | "progress" | "name";

interface MissionFilters {
	difficulties: readonly string[];
	maps: readonly string[];
	query: string;
	rotation: boolean;
	sort: MissionSort;
	status: Status;
}

interface SeasonFilters {
	sort: SeasonSort;
	status: Status;
}

interface MissionRow {
	done: boolean;
	entry: Mission;
	goal: number;
	index: number;
	level: number;
	mapLabel: string;
	progress: number;
	rotation: boolean;
}

/** Easiest first. A mission's level is its place in this list, from 1. */
const DIFFICULTY_ORDER = [
	"normal",
	"intermediate",
	"advanced",
	"expert",
	"nightmare",
] as const;

const MISSION_SORTS: readonly {
	id: MissionSort;
	label: string;
	personal?: boolean;
}[] = [
	{ id: "map", label: "Map" },
	{ id: "easy", label: "Easiest first" },
	{ id: "hard", label: "Hardest first" },
	{ id: "long", label: "Most waves" },
	{ id: "short", label: "Fewest waves" },
	{ id: "name", label: "Name, A to Z" },
	{ id: "progress", label: "Closest to done", personal: true },
];

const SEASON_SORTS: readonly {
	id: SeasonSort;
	label: string;
	personal?: boolean;
}[] = [
	{ id: "board", label: "Board order" },
	{ id: "progress", label: "Closest to done", personal: true },
	{ id: "name", label: "Name, A to Z" },
];

const NO_MISSION_FILTERS: MissionFilters = {
	difficulties: [],
	maps: [],
	query: "",
	rotation: false,
	sort: "map",
	status: "all",
};

const NO_SEASON_FILTERS: SeasonFilters = { sort: "board", status: "all" };

// The last filters stay while the tab is open, so a trip to Play and back does
// not reset the board. Only click handlers write here, never the server.
const remembered = {
	mission: NO_MISSION_FILTERS,
	season: NO_SEASON_FILTERS,
};

function difficultyLabel(id: string): string {
	return DIFFICULTY_LABELS[id] ?? id;
}

function waveCount(waves: number): string {
	return waves === 1 ? "1 wave" : `${waves} waves`;
}

function toggled(list: readonly string[], id: string): readonly string[] {
	return list.includes(id)
		? list.filter((entry) => entry !== id)
		: [...list, id];
}

function ratio(progress: number, goal: number): number {
	return goal > 0 ? Math.min(progress / goal, 1) : 0;
}

/** Open work first, the nearest to its goal on top, paid work last. */
function byProgress(
	a: { done: boolean; goal: number; progress: number },
	b: { done: boolean; goal: number; progress: number }
): number {
	if (a.done !== b.done) {
		return a.done ? 1 : -1;
	}
	return ratio(b.progress, b.goal) - ratio(a.progress, a.goal);
}

function matchesStatus(done: boolean, status: Status): boolean {
	if (status === "all") {
		return true;
	}
	return status === "done" ? done : !done;
}

/** Does this mission pass the filters? `skip` leaves one group out, which is
 * how a chip counts what it would show if it were pressed. */
function passes(
	row: MissionRow,
	filters: MissionFilters,
	skip?: "difficulties" | "maps"
): boolean {
	const words = filters.query.trim().toLowerCase();
	if (
		words &&
		!`${row.entry.name} ${row.mapLabel}`.toLowerCase().includes(words)
	) {
		return false;
	}
	if (filters.rotation && !row.rotation) {
		return false;
	}
	if (!matchesStatus(row.done, filters.status)) {
		return false;
	}
	if (
		skip !== "maps" &&
		filters.maps.length > 0 &&
		!filters.maps.includes(row.entry.mapId)
	) {
		return false;
	}
	return (
		skip === "difficulties" ||
		filters.difficulties.length === 0 ||
		filters.difficulties.includes(row.entry.difficulty)
	);
}

function sortMissions(
	rows: readonly MissionRow[],
	sort: MissionSort
): MissionRow[] {
	const sorted = [...rows];
	const byBoard = (a: MissionRow, b: MissionRow) => a.index - b.index;
	const compare: Record<MissionSort, (a: MissionRow, b: MissionRow) => number> =
		{
			easy: (a, b) =>
				a.level - b.level || a.entry.waves - b.entry.waves || byBoard(a, b),
			hard: (a, b) =>
				b.level - a.level || b.entry.waves - a.entry.waves || byBoard(a, b),
			long: (a, b) => b.entry.waves - a.entry.waves || byBoard(a, b),
			map: byBoard,
			name: (a, b) => a.entry.name.localeCompare(b.entry.name),
			progress: (a, b) => byProgress(a, b) || byBoard(a, b),
			short: (a, b) => a.entry.waves - b.entry.waves || byBoard(a, b),
		};
	return sorted.sort(compare[sort]);
}

/** Difficulty as lit diamonds: one for Normal, five for Nightmare. */
function Pips({ level }: { level: number }) {
	return (
		<span aria-hidden="true" className="ct-pips" data-level={level}>
			{DIFFICULTY_ORDER.map((id, index) => (
				<i className={index < level ? "is-on" : ""} key={id} />
			))}
		</span>
	);
}

/** One filter button. A count of zero means pressing it would show nothing. */
function Chip({
	children,
	count,
	on,
	onPress,
}: {
	children: ReactNode;
	count?: number;
	on: boolean;
	onPress: () => void;
}) {
	return (
		<button
			aria-pressed={on}
			className={on ? "is-on" : ""}
			disabled={count === 0 && !on}
			onClick={onPress}
			type="button"
		>
			{children}
			{count === undefined ? null : <i>{count}</i>}
		</button>
	);
}

function SortSelect<Key extends string>({
	authenticated,
	label,
	onChange,
	options,
	value,
}: {
	authenticated: boolean;
	label: string;
	onChange: (value: Key) => void;
	options: readonly { id: Key; label: string; personal?: boolean }[];
	value: Key;
}) {
	return (
		<label className="ct-sort">
			<span>Sort by</span>
			<select
				aria-label={label}
				onChange={(event) => onChange(event.target.value as Key)}
				value={value}
			>
				{options
					.filter((option) => authenticated || !option.personal)
					.map((option) => (
						<option key={option.id} value={option.id}>
							{option.label}
						</option>
					))}
			</select>
		</label>
	);
}

/** The mission's robots as TF2's wave bar draws them, and the bounties that
 * name them. A robot opens its file from the Collector's Book. */
function MissionRobots({
	authenticated,
	missionId,
	snapshot,
}: {
	authenticated: boolean;
	missionId: string;
	snapshot: PortalSnapshot;
}) {
	const [file, setFile] = useState<RobotFile | null>(null);
	const log = useRobotLog(authenticated);
	const robots = robotsOfMission(missionId);
	const bounties = bountiesOfMission(missionId);
	if (robots.length === 0) {
		return null;
	}
	// A bounty's progress, once the API lists it among the contracts.
	const progressOf = (contractId: string) =>
		authenticated
			? (snapshot.missionContracts.find((entry) => entry.id === contractId)
					?.progress ?? 0)
			: 0;
	const cleared = new Set(
		snapshot.missionContracts
			.filter(
				(contract) =>
					authenticated &&
					contract.statKey === "missionsCompleted" &&
					contract.progress >= contract.goal
			)
			.map((contract) => contract.mission)
	);
	const open = (robotId: string) => {
		const index = MVM_ROBOTS.findIndex((entry) => entry.id === robotId);
		const robot = MVM_ROBOTS[index];
		if (!robot) {
			return;
		}
		const seenIn = robot.missions.filter((m) =>
			cleared.has(m.missionId)
		).length;
		const line = log?.get(robot.id);
		setFile({
			log: line,
			number: index + 1,
			robot,
			seen: Boolean(line) || seenIn > 0,
			seenIn,
		});
	};
	return (
		<div className="ct-robots">
			<p className="ct-robots__label">
				Robots on this mission <small>{robots.length}</small>
			</p>
			<ul className="ct-wavebar">
				{robots.map(({ robot, sighting }) => (
					<li key={robot.id}>
						<button
							aria-label={`${robot.name}, ${ROBOT_KIND_LABELS[robot.kind]}`}
							className="ct-wavebar__tile"
							data-kind={robot.kind}
							data-sound="expand"
							onClick={() => open(robot.id)}
							title={`${robot.name} · ${sighting.waves.length === 1 ? "wave" : "waves"} ${sighting.waves.join(", ")}`}
							type="button"
						>
							{/* biome-ignore lint/performance/noImgElement: small local icon */}
							<img alt="" height={44} src={robotIcon(robot)} width={44} />
							{sighting.count > 1 ? <i>{sighting.count}</i> : null}
						</button>
					</li>
				))}
			</ul>
			{bounties.map((entry) => {
				const robot = MVM_ROBOTS.find((r) => r.id === entry.robotId);
				if (!robot) {
					return null;
				}
				const done = progressOf(entry.id);
				const poster = entry.tier === "headliner";
				return (
					<article
						className={poster ? "ct-wanted" : "ct-bounty"}
						data-kind={robot.kind}
						key={entry.id}
					>
						{poster ? (
							<div className="ct-wanted__stage">
								<MercStage
									classId={robot.id}
									className="rb-stage"
									fallbackSrc={robotIcon(robot)}
									label={robot.name}
									modelUrl={robotModel(robot)}
								/>
								<span aria-hidden="true" className="ct-wanted__floor" />
							</div>
						) : (
							<span className="ct-bounty__art" data-kind={robot.kind}>
								{/* biome-ignore lint/performance/noImgElement: small local icon */}
								<img alt="" height={52} src={robotIcon(robot)} width={52} />
							</span>
						)}
						<div className="ct-bounty__text">
							<small>{poster ? "Wanted" : "Bounty"}</small>
							{poster ? (
								<h3 className="ct-wanted__name">{robot.name}</h3>
							) : null}
							<b>{entry.title}</b>
							<span>{playerFacing(entry.description)}</span>
							<span className="ct-cp">
								<Meter max={entry.goal} value={Math.min(done, entry.goal)} />
								<small>
									{authenticated ? `${formatNumber(done)} / ` : ""}
									{entry.goal} CP · {entry.points} CP each
								</small>
							</span>
							<ul className="ct-bonus">
								{entry.objectives.map((objective) => (
									<li key={objective.id}>
										<span>
											<b>Bonus: {objective.title}</b>
											{objective.description}
										</span>
										<em>
											{authenticated
												? `${Math.min(progressOf(objective.id), objective.times)}/${objective.times}`
												: `x${objective.times}`}{" "}
											· {objective.points} CP
										</em>
									</li>
								))}
							</ul>
							<span className="ct-bounty__foot">
								<em className="ct-bounty__pay">
									+{formatNumber(entry.reward.bonusXp)} XP
								</em>
								<button
									className="rn-btn rn-btn--sm"
									data-sound="expand"
									onClick={() => open(entry.robotId)}
									type="button"
								>
									Open its file
								</button>
							</span>
						</div>
					</article>
				);
			})}
			{file ? <RobotDossier file={file} onClose={() => setFile(null)} /> : null}
		</div>
	);
}

function MissionSheet({
	authenticated,
	row,
	snapshot,
}: {
	authenticated: boolean;
	row: MissionRow;
	snapshot: PortalSnapshot;
}) {
	const mission = row.entry;
	const contract = snapshot.missionContracts.find(
		(entry) => entry.mission === mission.id
	);
	return (
		<article className="rn-paper ct-sheet" key={mission.id}>
			<div className="ct-sheet__photo">
				<Image
					alt=""
					fill
					sizes="(max-width: 1100px) 100vw, 55vw"
					src={mapHeroImage(mission.mapId)}
				/>
				<Link
					className="ct-sheet__site"
					href={`/records/map/${encodeURIComponent(mission.mapId)}` as Route}
					title={`${row.mapLabel} profile`}
				>
					{row.mapLabel}
				</Link>
			</div>
			<p className="ct-sheet__label">
				{difficultyLabel(mission.difficulty)} · {waveCount(mission.waves)}
			</p>
			<h2>{mission.name}</h2>
			<dl className="ct-sheet__facts">
				<div>
					<dt>Objective</dt>
					<dd>
						{contract?.title ?? "Finish the mission"}
						{/* A plain "clear the mission" contract says it all in its title. */}
						{contract && contract.statKey !== "missionsCompleted" ? (
							<small>{playerFacing(contract.description)}</small>
						) : null}
					</dd>
				</div>
				<div>
					<dt>Progress</dt>
					<dd>
						{authenticated
							? `${formatNumber(Math.min(row.progress, row.goal))} of ${formatNumber(row.goal)}`
							: "Sign in to track"}
						{authenticated ? (
							<Meter max={row.goal} value={row.progress} />
						) : null}
					</dd>
				</div>
			</dl>
			<MissionRobots
				authenticated={authenticated}
				missionId={mission.id}
				snapshot={snapshot}
			/>
			<div className="ct-sheet__pay">
				<div className="ct-sheet__prize">
					{contract ? <RewardIcon reward={contract.reward} /> : null}
					<div>
						<span>Pay</span>
						<b>{contract ? rewardLine(contract.reward) : "Mission reward"}</b>
					</div>
				</div>
				{authenticated && !row.done ? (
					<button
						className="rn-btn rn-btn--sm"
						data-sound="expand"
						onClick={() => toast.success(`Tracking ${mission.name}`)}
						type="button"
					>
						Track this
					</button>
				) : null}
			</div>
			{row.done ? <span className="rn-stamp ct-sheet__stamp">Paid</span> : null}
		</article>
	);
}

function MissionList({
	grouped,
	onPick,
	rows,
	selectedId,
}: {
	grouped: boolean;
	onPick: (id: string) => void;
	rows: readonly MissionRow[];
	selectedId: string;
}) {
	// Keep the picked mission in sight inside the list, without moving the page.
	const list = useRef<HTMLDivElement>(null);
	useEffect(() => {
		const box = list.current;
		const picked = box?.querySelector<HTMLElement>(
			`[data-mission="${CSS.escape(selectedId)}"]`
		);
		if (!(box && picked)) {
			return;
		}
		const top = picked.offsetTop - box.offsetTop;
		const hidden =
			top < box.scrollTop ||
			top + picked.offsetHeight > box.scrollTop + box.clientHeight;
		if (hidden) {
			box.scrollTop = Math.max(0, top - 40);
		}
	}, [selectedId]);
	return (
		<div className="rn-rows ct-list__rows" ref={list}>
			{rows.map((row, position) => {
				const { entry } = row;
				const startsGroup =
					grouped && rows[position - 1]?.entry.mapId !== entry.mapId;
				let note = row.rotation ? "This week" : "";
				if (row.done) {
					note = "Paid";
				}
				return (
					<div className="ct-list__item" data-mission={entry.id} key={entry.id}>
						{startsGroup ? (
							<p className="ct-group">
								{row.mapLabel}
								<small>
									{
										rows.filter((other) => other.entry.mapId === entry.mapId)
											.length
									}
								</small>
							</p>
						) : null}
						<button
							aria-pressed={entry.id === selectedId}
							className={`rn-row ${entry.id === selectedId ? "is-on" : ""} ${row.done ? "is-done" : ""}`}
							onClick={() => onPick(entry.id)}
							type="button"
						>
							<span className="rn-row__name">
								{entry.name}
								<small>
									{row.mapLabel} · {waveCount(entry.waves)}
								</small>
							</span>
							<span className="rn-row__value">
								{difficultyLabel(entry.difficulty)}
								<small>
									{note ? <em>{note}</em> : null}
									<Pips level={row.level} />
								</small>
							</span>
						</button>
					</div>
				);
			})}
		</div>
	);
}

function MissionContracts({
	authenticated,
	snapshot,
}: {
	authenticated: boolean;
	snapshot: PortalSnapshot;
}) {
	const [saved, setSaved] = useState(remembered.mission);
	const [selectedId, setSelectedId] = useState(
		() =>
			snapshot.missionCatalog.find(
				(entry) => entry.mapId === snapshot.week.map.id
			)?.id ??
			snapshot.missionCatalog[0]?.id ??
			""
	);
	if (snapshot.missionCatalog.length === 0) {
		return <EmptyState title="No contracts posted" />;
	}

	// Open, done and "closest to done" need an account. Signed out they fall
	// back to the plain board.
	const filters: MissionFilters = authenticated
		? saved
		: {
				...saved,
				sort: saved.sort === "progress" ? "map" : saved.sort,
				status: "all",
			};
	const change = (patch: Partial<MissionFilters>) => {
		const next = { ...saved, ...patch };
		remembered.mission = next;
		setSaved(next);
	};

	const all: MissionRow[] = snapshot.missionCatalog.map((entry, index) => {
		const contract = snapshot.missionContracts.find(
			(candidate) => candidate.mission === entry.id
		);
		const progress = contract?.progress ?? 0;
		const goal = contract?.goal ?? entry.waves;
		return {
			done: authenticated && progress >= goal,
			entry,
			goal,
			index,
			level:
				DIFFICULTY_ORDER.indexOf(
					entry.difficulty as (typeof DIFFICULTY_ORDER)[number]
				) + 1,
			mapLabel: findMapById(entry.mapId)?.label ?? entry.mapId,
			progress,
			rotation: entry.mapId === snapshot.week.map.id,
		};
	});
	const rows = sortMissions(
		all.filter((row) => passes(row, filters)),
		filters.sort
	);
	const selected = rows.find((row) => row.entry.id === selectedId) ?? rows[0];

	const maps = [...new Map(all.map((row) => [row.entry.mapId, row])).values()];
	const difficulties = DIFFICULTY_ORDER.filter((id) =>
		all.some((row) => row.entry.difficulty === id)
	);
	const forMaps = all.filter((row) => passes(row, filters, "maps"));
	const forDifficulties = all.filter((row) =>
		passes(row, filters, "difficulties")
	);
	const forStatus = all.filter((row) =>
		passes(row, { ...filters, status: "all" })
	);
	const filtered =
		filters.maps.length > 0 ||
		filters.difficulties.length > 0 ||
		filters.query.trim() !== "" ||
		filters.rotation ||
		filters.status !== "all";

	return (
		<section aria-label="Mission contracts" data-testid="contracker-shell">
			<Rule
				note={
					filtered
						? `${rows.length} of ${all.length} missions`
						: `${all.length} missions`
				}
			>
				Mission contracts
			</Rule>

			<search aria-label="Filter mission contracts" className="ct-filter">
				<div className="ct-filter__top">
					<input
						aria-label="Find a mission"
						className="rn-input"
						onChange={(event) => change({ query: event.target.value })}
						placeholder="Find a mission or map"
						type="search"
						value={filters.query}
					/>
					{filtered ? (
						<button
							className="ct-clear"
							onClick={() =>
								change({ ...NO_MISSION_FILTERS, sort: saved.sort })
							}
							type="button"
						>
							Clear filters
						</button>
					) : null}
					<SortSelect
						authenticated={authenticated}
						label="Sort mission contracts"
						onChange={(sort) => change({ sort })}
						options={MISSION_SORTS}
						value={filters.sort}
					/>
				</div>

				<div className="ct-filter__row">
					<span className="ct-filter__label" id="ct-filter-map">
						Map
					</span>
					{/* biome-ignore lint/a11y/useSemanticElements: a fieldset cannot be a flex row of chips */}
					<div
						aria-labelledby="ct-filter-map"
						className="rn-picks"
						role="group"
					>
						<Chip
							on={filters.maps.length === 0}
							onPress={() => change({ maps: [] })}
						>
							All maps
						</Chip>
						{maps.map((row) => (
							<Chip
								count={
									forMaps.filter(
										(other) => other.entry.mapId === row.entry.mapId
									).length
								}
								key={row.entry.mapId}
								on={filters.maps.includes(row.entry.mapId)}
								onPress={() =>
									change({ maps: toggled(filters.maps, row.entry.mapId) })
								}
							>
								{row.mapLabel}
							</Chip>
						))}
					</div>
				</div>

				<div className="ct-filter__row">
					<span className="ct-filter__label" id="ct-filter-difficulty">
						Difficulty
					</span>
					{/* biome-ignore lint/a11y/useSemanticElements: a fieldset cannot be a flex row of chips */}
					<div
						aria-labelledby="ct-filter-difficulty"
						className="rn-picks"
						role="group"
					>
						<Chip
							on={filters.difficulties.length === 0}
							onPress={() => change({ difficulties: [] })}
						>
							Any
						</Chip>
						{difficulties.map((id) => (
							<Chip
								count={
									forDifficulties.filter((row) => row.entry.difficulty === id)
										.length
								}
								key={id}
								on={filters.difficulties.includes(id)}
								onPress={() =>
									change({ difficulties: toggled(filters.difficulties, id) })
								}
							>
								<Pips level={DIFFICULTY_ORDER.indexOf(id) + 1} />
								{difficultyLabel(id)}
							</Chip>
						))}
					</div>
				</div>

				<div className="ct-filter__row">
					<span className="ct-filter__label" id="ct-filter-show">
						Show
					</span>
					{/* biome-ignore lint/a11y/useSemanticElements: a fieldset cannot be a flex row of chips */}
					<div
						aria-labelledby="ct-filter-show"
						className="rn-picks"
						role="group"
					>
						{authenticated ? (
							<>
								<Chip
									on={filters.status === "all"}
									onPress={() => change({ status: "all" })}
								>
									Everything
								</Chip>
								<Chip
									count={forStatus.filter((row) => !row.done).length}
									on={filters.status === "open"}
									onPress={() => change({ status: "open" })}
								>
									Open
								</Chip>
								<Chip
									count={forStatus.filter((row) => row.done).length}
									on={filters.status === "done"}
									onPress={() => change({ status: "done" })}
								>
									Done
								</Chip>
								<span aria-hidden="true" className="ct-filter__gap" />
							</>
						) : null}
						<Chip
							count={
								all.filter(
									(row) =>
										row.rotation && passes(row, { ...filters, rotation: false })
								).length
							}
							on={filters.rotation}
							onPress={() => change({ rotation: !filters.rotation })}
						>
							This week only
						</Chip>
					</div>
				</div>
			</search>

			{selected ? (
				<div className="ct">
					<MissionList
						grouped={filters.sort === "map"}
						onPick={setSelectedId}
						rows={rows}
						selectedId={selected.entry.id}
					/>
					<MissionSheet
						authenticated={authenticated}
						row={selected}
						snapshot={snapshot}
					/>
				</div>
			) : (
				<EmptyState title="No mission fits these filters" />
			)}
		</section>
	);
}

function SeasonContracts({
	authenticated,
	snapshot,
}: {
	authenticated: boolean;
	snapshot: PortalSnapshot;
}) {
	const [saved, setSaved] = useState(remembered.season);
	const filters: SeasonFilters = authenticated ? saved : NO_SEASON_FILTERS;
	const change = (patch: Partial<SeasonFilters>) => {
		const next = { ...saved, ...patch };
		remembered.season = next;
		setSaved(next);
	};
	const isDone = (contract: SeasonContract) =>
		authenticated && contract.progress >= contract.goal;
	const all = snapshot.seasonContracts;
	const shown = all.filter((contract) =>
		matchesStatus(isDone(contract), filters.status)
	);
	if (filters.sort === "name") {
		shown.sort((a, b) => a.title.localeCompare(b.title));
	}
	if (filters.sort === "progress") {
		shown.sort((a, b) =>
			byProgress({ ...a, done: isDone(a) }, { ...b, done: isDone(b) })
		);
	}
	const doneCount = all.filter(isDone).length;

	return (
		<section aria-label="Season contracts">
			<Rule note={snapshot.season.label}>Season contracts</Rule>
			{authenticated && all.length > 0 ? (
				<search
					aria-label="Filter season contracts"
					className="ct-filter ct-filter--season"
				>
					<div className="ct-filter__top">
						{/* biome-ignore lint/a11y/useSemanticElements: a fieldset cannot be a flex row of chips */}
						<div
							aria-label="Show season contracts"
							className="rn-picks"
							role="group"
						>
							<Chip
								count={all.length}
								on={filters.status === "all"}
								onPress={() => change({ status: "all" })}
							>
								Everything
							</Chip>
							<Chip
								count={all.length - doneCount}
								on={filters.status === "open"}
								onPress={() => change({ status: "open" })}
							>
								Open
							</Chip>
							<Chip
								count={doneCount}
								on={filters.status === "done"}
								onPress={() => change({ status: "done" })}
							>
								Done
							</Chip>
						</div>
						<SortSelect
							authenticated={authenticated}
							label="Sort season contracts"
							onChange={(sort) => change({ sort })}
							options={SEASON_SORTS}
							value={filters.sort}
						/>
					</div>
				</search>
			) : null}
			{all.length === 0 ? <EmptyState title="No season contracts yet" /> : null}
			{all.length > 0 && shown.length === 0 ? (
				<EmptyState
					title={
						filters.status === "done"
							? "Nothing paid out yet"
							: "Every season contract is paid"
					}
				/>
			) : null}
			{shown.length > 0 ? (
				<ul className="rn-slips ct-season">
					{shown.map((contract) => {
						const done = isDone(contract);
						return (
							<li
								className={`rn-slip ${done ? "is-done" : ""}`}
								key={contract.id}
							>
								<div className="rn-slip__body">
									<b>{contract.title}</b>
									<span>{objectiveLine(contract)}</span>
									{authenticated ? (
										<>
											<Meter max={contract.goal} value={contract.progress} />
											<small>
												{formatNumber(
													Math.min(contract.progress, contract.goal)
												)}{" "}
												of {formatNumber(contract.goal)}
											</small>
										</>
									) : null}
								</div>
								<SlipPay reward={contract.reward} />
								{done ? <span className="rn-stamp">Paid</span> : null}
							</li>
						);
					})}
				</ul>
			) : null}
		</section>
	);
}

export function ContractsView({
	authenticated,
	snapshot,
}: {
	authenticated: boolean;
	snapshot: PortalSnapshot;
}) {
	return (
		<div className="rn-view">
			{authenticated ? null : <AuthStrip what="track your contracts" />}

			<MissionContracts authenticated={authenticated} snapshot={snapshot} />
			<ClassMasteryBoard authenticated={authenticated} snapshot={snapshot} />
			<SeasonContracts authenticated={authenticated} snapshot={snapshot} />
		</div>
	);
}
