"use client";

// Contracts: pick a Mission contract from the list, read its objective and
// pay on the sheet, and follow the season contracts under it.

import type { PortalSnapshot } from "@renown/game-data";
import { findMapById } from "@renown/game-data";
import Image from "next/image";
import { useState } from "react";
import { toast } from "sonner";

import {
	DIFFICULTY_LABELS,
	mapHeroImage,
	playerFacing,
	rewardLine,
} from "../playlist-data";
import {
	AuthStrip,
	Brief,
	EmptyState,
	formatNumber,
	Meter,
	Rule,
	SlipPay,
} from "./shared";

function MissionContracts({
	authenticated,
	snapshot,
}: {
	authenticated: boolean;
	snapshot: PortalSnapshot;
}) {
	const [selectedId, setSelectedId] = useState(
		() =>
			snapshot.missionCatalog.find(
				(entry) => entry.mapId === snapshot.week.map.id
			)?.id ??
			snapshot.missionCatalog[0]?.id ??
			""
	);
	const mission = snapshot.missionCatalog.find(
		(entry) => entry.id === selectedId
	);
	if (!mission) {
		return (
			<EmptyState title="No contracts posted">
				New contracts arrive with the next rotation.
			</EmptyState>
		);
	}
	const contract = snapshot.missionContracts.find(
		(entry) => entry.mission === mission.id
	);
	const mapLabel = findMapById(mission.mapId)?.label ?? mission.mapId;
	const progress = contract?.progress ?? 0;
	const goal = contract?.goal ?? mission.waves;
	const done = authenticated && progress >= goal;
	return (
		<section
			aria-label="Mission contracts"
			className="ct"
			data-testid="contracker-shell"
		>
			<div className="ct-list">
				<Rule note={`${snapshot.missionCatalog.length} missions`}>
					Mission contracts
				</Rule>
				<div className="rn-rows ct-list__rows">
					{snapshot.missionCatalog.map((entry) => (
						<button
							aria-pressed={entry.id === mission.id}
							className={`rn-row ${entry.id === mission.id ? "is-on" : ""}`}
							key={entry.id}
							onClick={() => setSelectedId(entry.id)}
							type="button"
						>
							<span className="rn-row__name">
								{entry.name}
								<small>
									{findMapById(entry.mapId)?.label ?? entry.mapId} ·{" "}
									{entry.waves} waves
								</small>
							</span>
							<span className="rn-row__value">
								{DIFFICULTY_LABELS[entry.difficulty] ?? entry.difficulty}
								{entry.mapId === snapshot.week.map.id ? (
									<small>This week</small>
								) : null}
							</span>
						</button>
					))}
				</div>
			</div>

			<article className="rn-paper ct-sheet" key={mission.id}>
				<div className="ct-sheet__photo">
					<Image
						alt=""
						fill
						sizes="(max-width: 1100px) 100vw, 55vw"
						src={mapHeroImage(mission.mapId)}
					/>
					<span className="ct-sheet__site">{mapLabel}</span>
				</div>
				<p className="ct-sheet__label">
					{DIFFICULTY_LABELS[mission.difficulty] ?? mission.difficulty} ·{" "}
					{mission.waves} waves
				</p>
				<h2>{mission.name}</h2>
				<dl className="ct-sheet__facts">
					<div>
						<dt>Objective</dt>
						<dd>
							{contract?.title ?? "Finish the mission"}
							<small>
								{contract
									? playerFacing(contract.description)
									: `Clear all ${mission.waves} waves.`}
							</small>
						</dd>
					</div>
					<div>
						<dt>Progress</dt>
						<dd>
							{authenticated
								? `${formatNumber(Math.min(progress, goal))} of ${formatNumber(goal)}`
								: "Sign in to track"}
							{authenticated ? <Meter max={goal} value={progress} /> : null}
						</dd>
					</div>
				</dl>
				<div className="ct-sheet__pay">
					<div>
						<span>Pay</span>
						<b>{contract ? rewardLine(contract.reward) : "Mission reward"}</b>
					</div>
					{authenticated && !done ? (
						<button
							className="rn-btn rn-btn--sm"
							onClick={() => toast.success(`Tracking ${mission.name}`)}
							type="button"
						>
							Track this
						</button>
					) : null}
				</div>
				{done ? <span className="rn-stamp ct-sheet__stamp">Paid</span> : null}
			</article>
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
	const season = snapshot.seasonContracts.slice(0, 10);
	return (
		<div className="rn-view">
			<Brief
				label="On the board"
				value={`${snapshot.missionCatalog.length + snapshot.seasonContracts.length} contracts`}
			>
				A contract is one objective with a reward. Every Mission has one, and
				the season adds more that last until it ends.
			</Brief>
			{authenticated ? null : <AuthStrip what="track your contracts" />}

			<MissionContracts authenticated={authenticated} snapshot={snapshot} />

			<section aria-label="Season contracts">
				<Rule note={snapshot.season.label}>Season contracts</Rule>
				{season.length > 0 ? (
					<ul className="rn-slips ct-season">
						{season.map((contract) => {
							const done = authenticated && contract.progress >= contract.goal;
							return (
								<li
									className={`rn-slip ${done ? "is-done" : ""}`}
									key={contract.id}
								>
									<div className="rn-slip__body">
										<b>{contract.title}</b>
										<span>{playerFacing(contract.description)}</span>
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
				) : (
					<EmptyState title="No season contracts yet">
						They are posted when the season starts.
					</EmptyState>
				)}
			</section>
		</div>
	);
}
