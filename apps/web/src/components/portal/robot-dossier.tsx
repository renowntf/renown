"use client";

// A robot's file in the Collector's Book: its TF2 model on a turntable, its
// name and class, every mission that sends it and the waves it walks in on,
// and the bounties that name it. A robot you have not met yet is a shadow
// and its file says where to find it.

import type { MvmRobotDefinition, MvmRobotKind } from "@renown/game-data";
import {
	findMapById,
	MVM_MISSIONS,
	MVM_ROBOT_BOUNTIES,
	waveList,
} from "@renown/game-data";
import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import type { RobotLogLine } from "../use-robot-log";
import { MercStage } from "./merc-stage";
import { formatNumber } from "./shared";

const ROBOT_ASSETS = "/assets/renown/robots";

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

/** The class models that have a giant build of their own in TF2. */
const GIANT_BUILDS = new Set(["scout", "soldier", "pyro", "demo", "heavy"]);

/** The robot's own TF2 model: giants of five classes have a bigger build. */
export function robotModel(robot: MvmRobotDefinition): string {
	if (robot.kind === "tank") {
		return `${ROBOT_ASSETS}/models/tank.glb`;
	}
	if (robot.id === "sentry-buster") {
		return `${ROBOT_ASSETS}/models/sentry_buster.glb`;
	}
	const cls = (robot.className ?? "soldier")
		.toLowerCase()
		.replace("demoman", "demo");
	const giant = robot.kind === "boss" || robot.kind === "giant";
	return `${ROBOT_ASSETS}/models/${giant && GIANT_BUILDS.has(cls) ? `${cls}_boss` : cls}.glb`;
}

export interface RobotFile {
	/** What the game's robot log says, when the API has one. */
	log?: RobotLogLine;
	number: number;
	robot: MvmRobotDefinition;
	seen: boolean;
	/** Missions cleared that send it. */
	seenIn: number;
}

function missionName(id: string): { map: string; name: string } {
	const mission = MVM_MISSIONS.find((entry) => entry.id === id);
	return {
		map: mission ? (findMapById(mission.mapId)?.label ?? mission.mapId) : id,
		name: mission?.name ?? id,
	};
}

export function RobotDossier({
	file,
	onClose,
}: {
	file: RobotFile;
	onClose: () => void;
}) {
	const { robot, seen } = file;
	const closeRef = useRef<HTMLButtonElement>(null);
	const onCloseRef = useRef(onClose);
	onCloseRef.current = onClose;
	const bounties = MVM_ROBOT_BOUNTIES.filter(
		(entry) => entry.robotId === robot.id
	);
	const totalCount = robot.missions.reduce((sum, m) => sum + m.count, 0);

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
						modelUrl={robotModel(robot)}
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
						{seen ? null : (
							<span className="rb-file__unseen">Not logged yet</span>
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
							<b>{robot.health > 0 ? formatNumber(robot.health) : "Varies"}</b>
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
									First met on <b>{missionName(file.log.firstMission).name}</b>
									{file.log.firstSeenAt
										? `, ${new Date(file.log.firstSeenAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}`
										: ""}
								</span>
							) : null}
						</div>
					) : null}

					{seen ? null : (
						<p className="rb-file__how">
							Clear {missionName(robot.missions[0]?.missionId ?? "").name}
							{robot.missions.length > 1
								? ` or any of ${robot.missions.length - 1} other missions`
								: ""}{" "}
							to log this robot.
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
											{missionName(entry.mission).name} · {entry.points} CP each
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
								const where = missionName(sighting.missionId);
								return (
									<li key={sighting.missionId}>
										<span>
											<b>{where.name}</b>
											<small>{where.map}</small>
										</span>
										<span className="rb-sightings__waves">
											{sighting.count > 0
												? `${sighting.count > 1 ? `About ${sighting.count}` : "One"}, ${waveList(sighting.waves)}`
												: `Support, ${waveList(sighting.waves)}`}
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
