"use client";

// The robots a map sends, grouped by rank, and the bounties posted there,
// on the map's profile (records-map.tsx).

import {
	MVM_ROBOTS,
	type MvmRobotBounty,
	robotHeadBadge,
	robotHeadStill,
} from "@renown/game-data";

import { RobotHead } from "../robot-head";
import { FestiveWeapon } from "./festive-weapon";
import type { ProfileMission } from "./records-map-data";
import { KIND_GROUPS, type RobotRank } from "./records-map-robot-lists";
import { formatNumber } from "./shared";

export function MapRobots({ ranks }: { ranks: readonly RobotRank[] }) {
	return (
		<section aria-labelledby="mp-robots" className="mp-section">
			<h3 className="mp-title" id="mp-robots">
				Who walks here
			</h3>
			<div className="mp-ranks">
				{ranks.map((rank) => (
					<div className="mp-rank" data-kind={rank.kind} key={rank.kind}>
						<h4>
							{KIND_GROUPS[rank.kind]}
							<span>{rank.robots.length}</span>
						</h4>
						<ul className="mp-robots">
							{rank.robots.map((robot) => (
								<li key={robot.id}>
									<RobotHead
										badge={robotHeadBadge(robot)}
										className="mp-robot__head"
										kind={robot.kind}
										name={robot.name}
										size={48}
										src={robotHeadStill(robot)}
									/>
									<FestiveWeapon loadout={robot.loadout} />
									<span>
										<b>{robot.name}</b>
										{robot.health > 0 ? (
											<small>{formatNumber(robot.health)} HP</small>
										) : null}
									</span>
								</li>
							))}
						</ul>
					</div>
				))}
			</div>
		</section>
	);
}

export function MapBounties({
	bounties,
	missions,
}: {
	bounties: readonly MvmRobotBounty[];
	missions: readonly ProfileMission[];
}) {
	return (
		<section aria-labelledby="mp-bounties" className="mp-section">
			<h3 className="mp-title" id="mp-bounties">
				Bounties posted here
				<small>{bounties.length} contracts</small>
			</h3>
			<ul className="mp-bounties">
				{bounties.map((bounty) => {
					const robot = MVM_ROBOTS.find((r) => r.id === bounty.robotId);
					const mission = missions.find((m) => m.popfile === bounty.mission);
					return (
						<li data-tier={bounty.tier} key={bounty.id}>
							{robot ? (
								<RobotHead
									badge={robotHeadBadge(robot, mission?.id)}
									className="mp-bounty__head"
									kind={robot.kind}
									name={robot.name}
									size={44}
									src={robotHeadStill(robot, mission?.id)}
								/>
							) : null}
							<span>
								<small>
									{bounty.tier === "headliner" ? "Wanted" : "Bounty"} ·{" "}
									{mission?.name}
								</small>
								<b>{bounty.title}</b>
							</span>
							<em>+{formatNumber(bounty.reward.bonusXp)} XP</em>
						</li>
					);
				})}
			</ul>
		</section>
	);
}
