"use client";

// A robot's file in the Collector's Book: its TF2 model on a turntable, its
// name and class, every mission that sends it and the waves it walks in on,
// and the bounties that name it. A robot you have not met yet is a shadow
// and its file says where to find it. On a phone the file is the site's
// bottom drawer, its name and Close staying put over the rest; on a wider
// screen the two-page card over the dimmed page it has always been.

import type { MvmRobotDefinition, MvmRobotKind } from "@renown/game-data";
import {
	MVM_ROBOT_BOUNTIES,
	robotHeadBadge,
	robotHeadStill,
} from "@renown/game-data";
import {
	Credenza,
	CredenzaClose,
	CredenzaContent,
	CredenzaTitle,
	useArrivingCredenza,
	useCredenzaPhone,
} from "@renown/ui/components/credenza";
import { type ReactNode, useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { zoneDay } from "@/lib/time-zone/format";
import { useTimeZone } from "@/lib/time-zone/store";
import { useHoldTab } from "../hold-tab";
import { RobotHead } from "../robot-head";
import type { RobotLogLine } from "../use-robot-log";
import { MercStage } from "./merc-stage";
import { robotMissionName } from "./robot-mission-name";
import { robotHealthText, sightingText } from "./robot-sightings";
import { robotStage } from "./robot-stage";
import { formatNumber } from "./shared";
import { StepKeys, type Steps } from "./step-keys";

import "../../styles/robots.css";

export const ROBOT_KIND_LABELS: Record<MvmRobotKind, string> = {
	boss: "Boss",
	giant: "Giant",
	robot: "Robot",
	support: "Support",
	tank: "Tank",
};

export interface RobotFile {
	/** What the game's robot log says, when the API has one. */
	log?: RobotLogLine;
	/** The mission it was opened from: its stage wears the loadout that
	 * mission's popfile gives it. */
	missionId?: string;
	number: number;
	robot: MvmRobotDefinition;
	/** The merc has met it, so it is collected (the robot log). */
	seen: boolean;
	/** Missions cleared that send it. */
	seenIn: number;
}

/** The file, from where its owner opens it until it is closed. The owner
 * renders it only while it is open. */
export function RobotDossier({
	file,
	onClose,
	steps = null,
}: {
	file: RobotFile;
	onClose: () => void;
	/** The list it was opened from: on a phone, the way to the next file. */
	steps?: Steps | null;
}) {
	const phone = useCredenzaPhone();
	const sheet = useArrivingCredenza(onClose);
	if (!phone) {
		return <WideFile file={file} onClose={onClose} />;
	}
	const { robot, seen } = file;
	return (
		<Credenza
			onClosed={sheet.onClosed}
			onOpenChange={sheet.onOpenChange}
			open={sheet.open}
		>
			<CredenzaContent
				className="rb-file"
				drawerClassName="rb-file--drawer"
				footer={steps ? <StepKeys steps={steps} /> : undefined}
				header={
					<div className="rb-file__bar" data-kind={robot.kind}>
						<FileHead file={file} stamp={false}>
							<CredenzaTitle className="rb-file__title">
								{robot.name}
							</CredenzaTitle>
						</FileHead>
						<CredenzaClose className="rb-file__close">Close</CredenzaClose>
					</div>
				}
			>
				<div data-kind={robot.kind} data-seen={seen} key={robot.id}>
					<FileStage file={file} />
					<div className="rb-file__text">
						<FileFacts army file={file} />
					</div>
				</div>
			</CredenzaContent>
		</Credenza>
	);
}

/** A wider screen: the card over the dimmed page. Focus goes to Close and
 * back to what had it, Tab stays in the card, Escape and a click on the page
 * around it close it, and the page under it stays still. */
function WideFile({ file, onClose }: { file: RobotFile; onClose: () => void }) {
	const { robot, seen } = file;
	const card = useRef<HTMLElement>(null);
	const closeRef = useRef<HTMLButtonElement>(null);
	const onCloseRef = useRef(onClose);
	onCloseRef.current = onClose;
	useHoldTab(card);

	useEffect(() => {
		const before = document.activeElement;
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
			if (before instanceof HTMLElement && before.isConnected) {
				before.focus();
			}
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
				ref={card}
				role="dialog"
			>
				<FileStage file={file} />

				<div className="rb-file__text">
					<FileHead eyebrow file={file}>
						<h3>{robot.name}</h3>
					</FileHead>
					<FileFacts file={file} />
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

/** The left page: the robot turning on its plinth, with its number. */
function FileStage({ file }: { file: RobotFile }) {
	const { robot, seen } = file;
	const stage = robotStage(robot, file.missionId);
	return (
		<div className="rb-file__stage">
			<span aria-hidden="true" className="rb-file__grid" />
			<MercStage
				classId={robot.id}
				className="rb-stage"
				fallbackSrc={robotHeadStill(robot, file.missionId, "large")}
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
	);
}

/** The robot's head, its name (the heading each container brings) and
 * whether it is collected yet. On the card the army line sits over it; in
 * the drawer that line and the stamp go under the stage, so the pinned bar
 * stays one short row. */
export function FileHead({
	children,
	eyebrow = false,
	file,
	stamp = true,
}: {
	children: ReactNode;
	eyebrow?: boolean;
	file: RobotFile;
	stamp?: boolean;
}) {
	const { robot } = file;
	return (
		<>
			{eyebrow ? <ArmyLine robot={robot} /> : null}
			<div className="rb-file__head">
				<RobotHead
					badge={robotHeadBadge(robot, file.missionId)}
					className="rb-file__icon"
					kind={robot.kind}
					loading="eager"
					name={robot.name}
					size={56}
					src={robotHeadStill(robot, file.missionId)}
				/>
				{children}
				{stamp ? <UnseenStamp file={file} /> : null}
			</div>
		</>
	);
}

/** "Not met yet", until the merc meets one. */
function UnseenStamp({ file }: { file: RobotFile }) {
	return file.seen ? null : (
		<span className="rb-file__unseen">Not met yet</span>
	);
}

function ArmyLine({ robot }: { robot: MvmRobotDefinition }) {
	return (
		<p className="rn-eyebrow">
			Gray Mann's army · {ROBOT_KIND_LABELS[robot.kind]}
		</p>
	);
}

/** The right page under the name: the facts, the robot log, how to collect
 * it, its bounties and the missions it walks in on. In the drawer the army
 * line leads it. */
function FileFacts({
	army = false,
	file,
}: {
	army?: boolean;
	file: RobotFile;
}) {
	const zone = useTimeZone();
	const { robot, seen } = file;
	const bounties = MVM_ROBOT_BOUNTIES.filter(
		(entry) => entry.robotId === robot.id
	);
	const totalCount = robot.missions.reduce((sum, m) => sum + m.count, 0);
	return (
		<>
			{army ? (
				<>
					<ArmyLine robot={robot} />
					<UnseenStamp file={file} />
				</>
			) : null}
			<ul className="rb-file__facts">
				<li>
					<span>Class</span>
					<b data-long={(robot.className ?? "Tank").length > 6 || undefined}>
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
						<b>{formatNumber(file.log.seen)}</b> met
					</span>
					{file.log.firstMission ? (
						<span>
							First met on <b>{robotMissionName(file.log.firstMission).name}</b>
							{file.log.firstSeenAt
								? `, ${zoneDay(file.log.firstSeenAt, zone)}`
								: ""}
						</span>
					) : null}
				</div>
			) : null}

			{seen ? null : (
				<p className="rb-file__how">
					{`Walks in on ${robotMissionName(robot.missions[0]?.missionId ?? "").name}${robot.missions.length > 1 ? ` or any of ${robot.missions.length - 1} other missions` : ""}. Meet it on your wave to collect it.`}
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
		</>
	);
}
