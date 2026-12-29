"use client";

// Mission contracts: filter and sort the missions, pick one from the list and
// read its sheet.

import type { PortalSnapshot } from "@renown/game-data";
import { findMapById } from "@renown/game-data";
import { useState } from "react";

import { Chip, Pips, SortSelect } from "./contracts-view-controls";
import { MissionList } from "./contracts-view-mission-list";
import { MissionSheet } from "./contracts-view-mission-sheet";
import {
	DIFFICULTY_ORDER,
	difficultyLabel,
	MISSION_SORTS,
	type MissionFilters,
	type MissionRow,
	NO_MISSION_FILTERS,
	passes,
	remembered,
	sortMissions,
	toggled,
} from "./contracts-view-model";
import { EmptyState, Rule } from "./shared";

export function MissionContracts({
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
			{/* The tab says Missions already: the heading is the count. */}
			<Rule>
				{filtered
					? `${rows.length} of ${all.length} missions`
					: `${all.length} missions`}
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
