"use client";

// The robots a map sends, grouped by rank, and the bounties posted there,
// on the map's profile (records-map.tsx).

import {
	MVM_ROBOTS,
	type MvmRobotBounty,
	robotHeadStill,
} from "@renown/game-data";

import { FestiveWeapon } from "./festive-weapon";
import {
	KIND_GROUPS,
	type ProfileMission,
	type RobotRank,
} from "./records-map-data";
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
									{/* biome-ignore lint/performance/noImgElement: small local picture */}
									<img
										alt=""
										height={48}
										loading="lazy"
										src={robotHeadStill(robot)}
										width={48}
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
								// biome-ignore lint/performance/noImgElement: small local picture
								<img
									alt=""
									height={44}
									loading="lazy"
									src={robotHeadStill(robot, mission?.id)}
									width={44}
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
