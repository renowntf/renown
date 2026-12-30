"use client";

// The robots a squad can be made of, in the site's sheet: a bottom drawer on
// a phone, a dialog on a wider screen. One class at a time, its regular
// robots first and its giants under them.

import {
	PLAYER_MISSION_ROBOTS,
	PLAYER_MISSION_TANK,
	type PlayerMissionRobot,
	playerMissionRobot,
	playerMissionRobotsOf,
	ROBOT_CLASS_LABELS,
	type TfClassId,
} from "@renown/game-data";
import { useState } from "react";

import { PartySheet, SheetHead } from "../portal/party-parts";
import { WorkshopHead } from "./wave-preview";

// The sheet's own look: the workshop loads nothing else that brings it.
import "../../styles/party.css";

/** The classes that have a robot here, in the list's order. */
const CLASSES: readonly TfClassId[] = [
	...new Set(
		PLAYER_MISSION_ROBOTS.flatMap(({ classId }) => (classId ? [classId] : []))
	),
];

function RobotGroup({
	label,
	onPick,
	picked,
	robots,
}: {
	label: string;
	onPick: (robot: string) => void;
	picked: string | null;
	robots: readonly PlayerMissionRobot[];
}) {
	return robots.length > 0 ? (
		<section aria-label={label} className="ws-pick__group">
			<h3>{label}</h3>
			<ul>
				{robots.map((robot) => (
					<li key={robot.id}>
						<button
							aria-pressed={robot.id === picked}
							className="ws-pick__robot"
							onClick={() => onPick(robot.id)}
							type="button"
						>
							<WorkshopHead robot={robot} size={44} />
							<span>
								<b>{robot.name}</b>
								<small>
									{robot.health > 0
										? `${robot.health.toLocaleString("en-US")} health`
										: "You set its health"}
								</small>
							</span>
						</button>
					</li>
				))}
			</ul>
		</section>
	) : null;
}

export function RobotPicker({
	onClose,
	onPick,
	picked,
}: {
	onClose: () => void;
	onPick: (robot: string) => void;
	/** The squad's robot now; null for a new squad. */
	picked: string | null;
}) {
	const [open, setOpen] = useState<TfClassId | null>(() =>
		picked === PLAYER_MISSION_TANK
			? null
			: ((picked ? playerMissionRobot(picked)?.classId : null) ?? "scout")
	);
	return (
		<PartySheet className="ws-pick" label="Pick a robot" onClose={onClose}>
			<SheetHead label="Mission workshop" onClose={onClose}>
				Pick a robot
			</SheetHead>
			<fieldset aria-label="Class" className="rn-picks">
				{[...CLASSES, null].map((classId) => (
					<button
						aria-pressed={classId === open}
						className={classId === open ? "is-on" : ""}
						key={classId ?? PLAYER_MISSION_TANK}
						onClick={() => setOpen(classId)}
						type="button"
					>
						{ROBOT_CLASS_LABELS[classId ?? PLAYER_MISSION_TANK]}
					</button>
				))}
			</fieldset>
			<RobotGroup
				label={open ? "Robots" : "Tank"}
				onPick={onPick}
				picked={picked}
				robots={playerMissionRobotsOf(open, false)}
			/>
			{open ? (
				<RobotGroup
					label="Giants"
					onPick={onPick}
					picked={picked}
					robots={playerMissionRobotsOf(open, true)}
				/>
			) : null}
		</PartySheet>
	);
}
