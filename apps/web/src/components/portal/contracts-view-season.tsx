"use client";

// Season contracts: the season's long goals, filtered by status and sorted.

import type { PortalSnapshot } from "@renown/game-data";
import { contractBars, isSmissmasContract } from "@renown/game-data";
import { useState } from "react";

import { objectiveLine } from "../playlist-data";
import { NewMark } from "../shell/new-mark";
import { useMarks } from "../shell/new-marks";
import { newMarkProps } from "../shell/new-marks-touch";
import { SlipPay } from "./contract-pay";
import { Chip, SortSelect } from "./contracts-view-controls";
import {
	byProgress,
	matchesStatus,
	NO_SEASON_FILTERS,
	remembered,
	SEASON_SORTS,
	type SeasonContract,
	type SeasonFilters,
} from "./contracts-view-model";
import { seasonContractThing } from "./new-things";
import { EmptyState, formatNumber, Meter, Rule } from "./shared";

export function SeasonContracts({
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
	// The Smissmas contracts have their own tab (season-event-view.tsx).
	const all = snapshot.seasonContracts.filter(
		(contract) => !isSmissmasContract(contract)
	);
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
	// Contracts new since the merc last looked wear the game's "!", and so
	// does each filter that shows one (shell/new-marks.ts).
	const { fresh } = useMarks();
	const isNew = (contract: SeasonContract) =>
		fresh.has(seasonContractThing(contract.id));
	const newOpen = all.some((contract) => isNew(contract) && !isDone(contract));
	const newDone = all.some((contract) => isNew(contract) && isDone(contract));
	const chipMark = (on: boolean) =>
		on ? <NewMark className="rn-new--section" /> : null;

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
								{chipMark(newOpen || newDone)}
							</Chip>
							<Chip
								count={all.length - doneCount}
								on={filters.status === "open"}
								onPress={() => change({ status: "open" })}
							>
								Open
								{chipMark(newOpen)}
							</Chip>
							<Chip
								count={doneCount}
								on={filters.status === "done"}
								onPress={() => change({ status: "done" })}
							>
								Done
								{chipMark(newDone)}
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
								{...newMarkProps(
									isNew(contract),
									seasonContractThing(contract.id)
								)}
							>
								{isNew(contract) ? <NewMark thing /> : null}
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
								<SlipPay
									bars={contractBars(contract)}
									reward={contract.reward}
								/>
								{done ? <span className="rn-stamp">Paid</span> : null}
							</li>
						);
					})}
				</ul>
			) : null}
		</section>
	);
}
