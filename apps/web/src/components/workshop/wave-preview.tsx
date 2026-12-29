"use client";

// How a wave will look, while it is made and on its shared page: TF2's wave
// bar, with the site's robot heads and how many of each come, and the robot
// picked on it turning in 3D as in its robot file.

import {
	type PlayerMissionRobot,
	type PlayerMissionWave,
	playerMissionWaveBar,
	robotHeadBadge,
	robotHeadStill,
} from "@renown/game-data";

import { MercStage } from "../portal/merc-stage";
import { ROBOT_KIND_LABELS } from "../portal/robot-dossier";
import { robotStage } from "../portal/robot-stage";
import { RobotHead } from "../robot-head";

/** A robot's head on the plate of its kind, as on the wave bar. */
export function WorkshopHead({
	robot,
	size,
}: {
	robot: PlayerMissionRobot;
	size: number;
}) {
	return (
		<RobotHead
			badge={robotHeadBadge(robot.robot)}
			kind={robot.robot.kind}
			name={robot.name}
			size={size}
			src={robotHeadStill(robot.robot)}
		/>
	);
}

export function WaveBar({
	label,
	onPick,
	picked,
	wave,
}: {
	label: string;
	onPick: (robot: string) => void;
	/** The robot on the stage. */
	picked: string | null;
	wave: PlayerMissionWave;
}) {
	const tiles = playerMissionWaveBar(wave);
	if (tiles.length === 0) {
		return <p className="ws-empty">No robots in this wave yet.</p>;
	}
	return (
		<div className="ct-wavebar">
			<ul aria-label={label}>
				{tiles.map(({ count, robot }) => (
					<li key={robot.id}>
						<button
							aria-label={`${count} ${robot.name}, show it`}
							aria-pressed={robot.id === picked}
							className="ct-wavebar__tile ws-tile"
							data-kind={robot.robot.kind}
							onClick={() => onPick(robot.id)}
							type="button"
						>
							<WorkshopHead robot={robot} size={44} />
							<i>{count}</i>
						</button>
					</li>
				))}
			</ul>
		</div>
	);
}

/** The robot to show first: the picked one while the wave still brings it,
 * else the wave's biggest. */
export function shownRobot(
	waves: readonly PlayerMissionWave[],
	picked: string | null
): PlayerMissionRobot | null {
	const robots = waves.flatMap((wave) =>
		playerMissionWaveBar(wave).map(({ robot }) => robot)
	);
	return (
		robots.find(({ id }) => id === picked) ??
		robots.find(({ boss }) => boss) ??
		robots.find(({ giant }) => giant) ??
		robots[0] ??
		null
	);
}

/** The robot in 3D, with its name and what it can take. */
export function RobotShow({
	health,
	robot,
}: {
	/** A Tank's health, which the maker sets. */
	health?: number | null;
	robot: PlayerMissionRobot;
}) {
	const stage = robotStage(robot.robot);
	const points = robot.health || health;
	return (
		<figure className="ws-show" data-kind={robot.robot.kind}>
			<div className="ws-show__stage">
				<MercStage
					classId={robot.id}
					className="rb-stage"
					fallbackSrc={robotHeadStill(robot.robot, null, "large")}
					key={robot.id}
					label={robot.name}
					modelUrl={stage.modelUrl}
					robot={stage.preview}
				/>
			</div>
			<figcaption>
				<b>{robot.name}</b>
				<span>
					{ROBOT_KIND_LABELS[robot.robot.kind]}
					{points ? ` · ${points.toLocaleString("en-US")} health` : ""}
				</span>
			</figcaption>
		</figure>
	);
}

/** The health of the wave's first Tank, for the stage. */
export function tankHealthIn(
	waves: readonly PlayerMissionWave[]
): number | null {
	for (const { squads } of waves) {
		const tank = squads.find(({ tankHealth }) => tankHealth !== null);
		if (tank) {
			return tank.tankHealth;
		}
	}
	return null;
}
