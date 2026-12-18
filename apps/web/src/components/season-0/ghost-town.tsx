// Ghost Town on the season update page.

import {
	DEFAULT_SEASON,
	MVM_MISSIONS,
	robotHeadBadge,
	robotHeadStill,
	robotsOfMission,
} from "@renown/game-data";
import Image from "next/image";

import { RobotHead } from "../robot-head";

const GHOST_TOWN = "mvm_ghost_town";

/** Ghost Town, the haunted Halloween map, this season. Every number is read
 * from its own mission file: one wave, every robot, every Tank. */
export function GhostTown() {
	const mission = MVM_MISSIONS.find((entry) => entry.id === GHOST_TOWN);
	const robots = robotsOfMission(GHOST_TOWN);
	const fighters = robots.filter(
		({ robot }) => robot.kind !== "support" && robot.kind !== "tank"
	);
	const total = fighters.reduce((sum, { sighting }) => sum + sighting.count, 0);
	const tanks =
		robots.find(({ robot }) => robot.kind === "tank")?.sighting.count ?? 0;
	const giants = fighters
		.filter(({ robot }) => robot.kind === "giant" || robot.kind === "boss")
		.reduce((sum, { sighting }) => sum + sighting.count, 0);
	if (!mission) {
		return null;
	}
	return (
		<section aria-labelledby="ghost-title" className="s0-ghost" id="ghost-town">
			<div className="s0-ghost__photo">
				<Image
					alt="Ghost Town in game: fog over the old mining street, pumpkins by the fence"
					fill
					sizes="(max-width: 900px) 100vw, 560px"
					src="/assets/maps/stills/phone/mvm_ghost_town.webp"
				/>
				<span aria-hidden="true" className="s0-ghost__fog" />
				<span className="s0-ghost__wave">
					<small>Wave</small>666
				</span>
			</div>
			<div className="s0-ghost__copy">
				<p className="s0-ghost__kicker">Also in {DEFAULT_SEASON.label}</p>
				<h2 id="ghost-title">Ghost Town</h2>
				<p className="s0-ghost__lead">
					{mission.name}, on Nightmare: one wave that never lets up. The robots
					keep coming, the dead walk the streets, and the bomb goes back to the
					start when its timer runs out. It is in the rotation all season.
				</p>
				<ul aria-label="Ghost Town by the numbers" className="s0-ghost__facts">
					<li>
						<b>1</b>
						<span>wave</span>
					</li>
					<li>
						<b>{total}</b>
						<span>robots</span>
					</li>
					<li>
						<b>{giants}</b>
						<span>giants</span>
					</li>
					<li>
						<b>{tanks}</b>
						<span>Tanks</span>
					</li>
				</ul>
				<ul aria-label="The robots it sends" className="s0-ghost__bar">
					{robots
						.filter(({ robot }) => robot.kind !== "support")
						.map(({ robot }) => (
							<li data-kind={robot.kind} key={robot.id}>
								<RobotHead
									badge={robotHeadBadge(robot, GHOST_TOWN)}
									kind={robot.kind}
									name={robot.name}
									size={36}
									src={robotHeadStill(robot, GHOST_TOWN)}
								/>
							</li>
						))}
				</ul>
				<p className="s0-ghost__where">
					Plays in <b>Missions</b>, <b>Expeditions</b> and <b>Elite Ops</b>.
					Clear it for its map stamp and the Ghost Town endurance contract.
				</p>
			</div>
		</section>
	);
}
