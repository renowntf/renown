"use client";

// The robots on a mission and the bounties that name them.

import type { PortalSnapshot } from "@renown/game-data";
import {
	bountiesOfMission,
	MVM_ROBOTS,
	robotsOfMission,
} from "@renown/game-data";
import { useState } from "react";

import { playerFacing } from "../playlist-data";
import { useRobotLog } from "../use-robot-log";
import { FestiveWeapon } from "./festive-weapon";
import { MercStage } from "./merc-stage";
import {
	ROBOT_KIND_LABELS,
	RobotDossier,
	type RobotFile,
	robotIcon,
	robotModel,
} from "./robot-dossier";
import { formatNumber, Meter } from "./shared";

/** The mission's robots as TF2's wave bar draws them, and the bounties that
 * name them. A robot opens its file from the Collector's Book. */
export function MissionRobots({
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
							<FestiveWeapon robotClass={robot.className} />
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
