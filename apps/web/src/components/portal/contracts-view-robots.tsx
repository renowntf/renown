"use client";

// The robots on a mission and the bounties that name them.

import type { PortalSnapshot } from "@renown/game-data";
import {
	bountiesOfMission,
	bountyCount,
	MVM_ROBOTS,
	robotHeadBadge,
	robotHeadStill,
	robotLoadoutOn,
} from "@renown/game-data";

import { playerFacing } from "../playlist-data";
import { RobotHead } from "../robot-head";
import { useOneSheet } from "../use-one-sheet";
import { useRobotLog } from "../use-robot-log";
import { FestiveWeapon } from "./festive-weapon";
import { MercStage } from "./merc-stage";
import {
	ROBOT_KIND_LABELS,
	RobotDossier,
	type RobotFile,
} from "./robot-dossier";
import { robotFileNumber } from "./robot-file-numbers";
import { type WaveBarTile, waveBar } from "./robot-sightings";
import { robotStage } from "./robot-stage";
import { formatNumber, Meter } from "./shared";
import { stepsOf } from "./step-keys";

import "../../styles/robots.css";

/** The mission's robots in the order of TF2's wave bar, each by its own head
 * as this mission dresses it, and the bounties that name them. A robot opens
 * its file from the Collector's Book. */
export function MissionRobots({
	authenticated,
	missionId,
	snapshot,
}: {
	authenticated: boolean;
	missionId: string;
	snapshot: PortalSnapshot;
}) {
	const { open: openFile, sheet, turn } = useOneSheet<RobotFile>();
	const log = useRobotLog(authenticated);
	const tiles = waveBar(missionId);
	const main = tiles.filter((tile) => tile.kind !== "support");
	const support = tiles.filter((tile) => tile.kind === "support");
	const bounties = bountiesOfMission(missionId);
	if (tiles.length === 0) {
		return null;
	}
	// A bounty's or bonus objective's count as the merc's game server last
	// reported it (the API sends bounty counts beside the contract lists).
	const progressOf = (contractId: string) =>
		authenticated ? bountyCount(snapshot.bountyProgress, contractId) : 0;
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
	const fileOf = (robotId: string): RobotFile | null => {
		const robot = MVM_ROBOTS.find((entry) => entry.id === robotId);
		// The number the Book gives the same file.
		const number = robotFileNumber(robotId);
		if (!robot || number === null) {
			return null;
		}
		const seenIn = robot.missions.filter((m) =>
			cleared.has(m.missionId)
		).length;
		const line = log?.get(robot.id);
		return {
			log: line,
			missionId,
			number,
			robot,
			seen: (line?.seen ?? 0) > 0 || (line?.destroyed ?? 0) > 0,
			seenIn,
		};
	};
	const open = (robotId: string) => {
		const file = fileOf(robotId);
		if (file) {
			openFile(file);
		}
	};
	// The robots in the order of the bar, each once: a phone goes from file
	// to file.
	const files = sheet
		? [...new Set([...main, ...support].map((tile) => tile.robot.id))].flatMap(
				(robotId) => fileOf(robotId) ?? []
			)
		: [];
	const tileItem = (tile: WaveBarTile) => (
		<li key={tile.robot.id}>
			<button
				aria-label={`${tile.robot.name}, ${ROBOT_KIND_LABELS[tile.kind]}`}
				className="ct-wavebar__tile"
				data-kind={tile.kind}
				data-sound="expand"
				onClick={() => open(tile.robot.id)}
				title={tile.title}
				type="button"
			>
				<RobotHead
					badge={robotHeadBadge(tile.robot, missionId)}
					kind={tile.kind}
					name={tile.robot.name}
					size={44}
					src={robotHeadStill(tile.robot, missionId)}
					title={tile.title}
				/>
				<FestiveWeapon loadout={robotLoadoutOn(tile.robot, missionId)} />
				{tile.count === null ? null : <i>{tile.count}</i>}
			</button>
		</li>
	);
	return (
		<div className="ct-robots">
			<p className="ct-robots__label">
				Robots on this mission <small>{tiles.length}</small>
			</p>
			{/* As in TF2, the robots that only come endlessly (a Mission block or
			    unlimited Support) stand apart at the end, under "Support". */}
			<div className="ct-wavebar">
				{main.length > 0 ? (
					<ul className="ct-wavebar__part">{main.map(tileItem)}</ul>
				) : null}
				{support.length > 0 ? (
					<div className="ct-wavebar__part ct-wavebar__part--support">
						<p className="ct-wavebar__label">Support</p>
						<ul>{support.map(tileItem)}</ul>
					</div>
				) : null}
			</div>
			{bounties.map((entry) => {
				const robot = MVM_ROBOTS.find((r) => r.id === entry.robotId);
				if (!robot) {
					return null;
				}
				const done = progressOf(entry.id);
				const poster = entry.tier === "headliner";
				const stage = robotStage(robot, missionId);
				const badge = robotHeadBadge(robot, missionId);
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
									fallbackSrc={robotHeadStill(robot, missionId, "large")}
									label={robot.name}
									modelUrl={stage.modelUrl}
									robot={stage.preview}
								/>
								<span aria-hidden="true" className="ct-wanted__floor" />
								{badge ? (
									// biome-ignore lint/performance/noImgElement: small local icon
									<img
										alt=""
										className="ct-wanted__badge"
										decoding="async"
										height={64}
										src={badge}
										title={robot.name}
										width={64}
									/>
								) : null}
							</div>
						) : (
							<span className="ct-bounty__art" data-kind={robot.kind}>
								<RobotHead
									badge={badge}
									kind={robot.kind}
									name={robot.name}
									size={52}
									src={robotHeadStill(robot, missionId)}
								/>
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
			{sheet ? (
				<RobotDossier
					file={sheet.of}
					key={sheet.key}
					onClose={sheet.close}
					steps={stepsOf(
						files,
						(file) => file.robot.id === sheet.of.robot.id,
						turn
					)}
				/>
			) : null}
		</div>
	);
}
