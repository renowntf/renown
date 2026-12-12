"use client";

// A robot's file in the Collector's Book: its TF2 model on a turntable, its
// name and class, every mission that sends it and the waves it walks in on,
// and the bounties that name it. A robot you have not met yet is a shadow
// and its file says where to find it.

import type { MvmRobotDefinition, MvmRobotKind } from "@renown/game-data";
import { MVM_ROBOT_BOUNTIES } from "@renown/game-data";
import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import type { RobotLogLine } from "../use-robot-log";
import { MercStage } from "./merc-stage";
import { robotMissionName } from "./robot-mission-name";
import { robotHealthText, sightingText } from "./robot-sightings";
import { ROBOT_ASSETS, robotStage } from "./robot-stage";
import { formatNumber } from "./shared";

export const ROBOT_KIND_LABELS: Record<MvmRobotKind, string> = {
	boss: "Boss",
	giant: "Giant",
	robot: "Robot",
	support: "Support",
	tank: "Tank",
};

/** TF2's wave bar icon of a robot. */
export function robotIcon(robot: Pick<MvmRobotDefinition, "icon">): string {
	return `${ROBOT_ASSETS}/${robot.icon}.png`;
}

export interface RobotFile {
	/** What the game's robot log says, when the API has one. */
	log?: RobotLogLine;
	/** The mission it was opened from: its stage wears the loadout that
	 * mission's popfile gives it. */
	missionId?: string;
	number: number;
	robot: MvmRobotDefinition;
	/** It walked in on the merc's wave (the robot log). */
	seen: boolean;
	/** Missions cleared that send it. */
	seenIn: number;
}

export function RobotDossier({
	file,
	onClose,
}: {
	file: RobotFile;
	onClose: () => void;
}) {
	const { robot, seen } = file;
	const collected = (file.log?.destroyed ?? 0) > 0;
	const closeRef = useRef<HTMLButtonElement>(null);
	const onCloseRef = useRef(onClose);
	onCloseRef.current = onClose;
	const bounties = MVM_ROBOT_BOUNTIES.filter(
		(entry) => entry.robotId === robot.id
	);
	const totalCount = robot.missions.reduce((sum, m) => sum + m.count, 0);
	const stage = robotStage(robot, file.missionId);

	useEffect(() => {
		closeRef.current?.focus();
		const onKey = (event: KeyboardEvent) => {
			if (event.key === "Escape") {
				onCloseRef.current();
			}
		};
		window.addEventListener("keydown", onKey);
		const { overflow } = document.body.style;
		document.body.style.overflow = "hidden";
		return () => {
			window.removeEventListener("keydown", onKey);
			document.body.style.overflow = overflow;
		};
	}, []);

	return createPortal(
		<div className="rn-app rb-veil">
			<button
				aria-label="Close"
				className="rb-veil__shade"
				data-sound="none"
				onClick={onClose}
				tabIndex={-1}
				type="button"
			/>
			<section
				aria-label={`${robot.name}, robot file`}
				aria-modal="true"
				className="rb-file"
				data-kind={robot.kind}
				data-seen={seen}
				role="dialog"
			>
				<div className="rb-file__stage">
					<span aria-hidden="true" className="rb-file__grid" />
					<MercStage
						classId={robot.id}
						className="rb-stage"
						fallbackSrc={robotIcon(robot)}
						label={robot.name}
						modelUrl={stage.modelUrl}
						robot={stage.preview}
						silhouette={!seen}
					/>
					<span aria-hidden="true" className="rb-file__plinth" />
					<span className="rb-file__number">
						No. {String(file.number).padStart(2, "0")}
					</span>
					<span className="rb-file__drag">Drag to turn</span>
				</div>

				<div className="rb-file__text">
					<p className="rn-eyebrow">
						Gray Mann's army · {ROBOT_KIND_LABELS[robot.kind]}
					</p>
					<div className="rb-file__head">
						{/* biome-ignore lint/performance/noImgElement: small local icon */}
						<img
							alt=""
							className="rb-file__icon"
							height={56}
							src={robotIcon(robot)}
							width={56}
						/>
						<h3>{robot.name}</h3>
						{collected ? null : (
							<span className="rb-file__unseen">
								{seen ? "Seen, not collected" : "Not seen yet"}
							</span>
						)}
					</div>

					<ul className="rb-file__facts">
						<li>
							<span>Class</span>
							<b
								data-long={(robot.className ?? "Tank").length > 6 || undefined}
							>
								{robot.className ?? "Tank"}
							</b>
						</li>
						<li>
							<span>Health</span>
							<b>{robotHealthText(robot)}</b>
						</li>
						<li>
							<span>Missions</span>
							<b>{robot.missions.length}</b>
						</li>
						{totalCount > 0 ? (
							<li>
								<span>Across all</span>
								<b>About {formatNumber(totalCount)}</b>
							</li>
						) : null}
					</ul>

					{file.log ? (
						<div className="rb-file__log">
							<span>
								<b>{formatNumber(file.log.destroyed)}</b> destroyed
							</span>
							<span>
								<b>{formatNumber(file.log.seen)}</b> seen
							</span>
							{file.log.firstMission ? (
								<span>
									First met on{" "}
									<b>{robotMissionName(file.log.firstMission).name}</b>
									{file.log.firstSeenAt
										? `, ${new Date(file.log.firstSeenAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}`
										: ""}
								</span>
							) : null}
						</div>
					) : null}

					{collected ? null : (
						<p className="rb-file__how">
							{seen
								? "Seen on your wave. Help destroy one to collect it."
								: `Walks in on ${robotMissionName(robot.missions[0]?.missionId ?? "").name}${robot.missions.length > 1 ? ` or any of ${robot.missions.length - 1} other missions` : ""}. See it on your wave, then help destroy one to collect it.`}
						</p>
					)}

					{bounties.length > 0 ? (
						<div className="rb-file__block">
							<h4>Bounties</h4>
							<ul className="rb-bounties">
								{bounties.map((entry) => (
									<li key={entry.id}>
										<b>{entry.title}</b>
										<span>
											{robotMissionName(entry.mission).name} · {entry.points} CP
											each
											{entry.objectives.length > 0
												? ` · bonus: ${entry.objectives.map((objective) => objective.title.toLowerCase()).join(", ")}`
												: ""}
										</span>
										<em>+{formatNumber(entry.reward.bonusXp)} XP</em>
									</li>
								))}
							</ul>
						</div>
					) : null}

					<div className="rb-file__block">
						<h4>Walks in on</h4>
						<ul className="rb-sightings">
							{robot.missions.map((sighting) => {
								const where = robotMissionName(sighting.missionId);
								return (
									<li key={sighting.missionId}>
										<span>
											<b>{where.name}</b>
											<small>{where.map}</small>
										</span>
										<span className="rb-sightings__waves">
											{sightingText(robot, sighting)}
										</span>
									</li>
								);
							})}
						</ul>
					</div>
				</div>

				<button
					className="rb-file__close"
					onClick={onClose}
					ref={closeRef}
					type="button"
				>
					Close
				</button>
			</section>
		</div>,
		document.body
	);
}
