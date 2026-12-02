"use client";

// A map's profile: the place itself, in its own colours. The photo and its
// scene line on top, then every mission on it with its world record and your
// best, the robots it sends, the bounties posted there, and its records.
// The look comes from map-themes.ts; the numbers from the game data and the
// records API.

import type { TimerMissionSummary } from "@renown/game-data";
import {
	bountiesOfMission,
	findMapById,
	MVM_MISSIONS,
	MVM_ROBOTS,
	robotsOfMission,
	WORKSHOP_MAPS,
	WORKSHOP_MISSIONS,
} from "@renown/game-data";
import Image from "next/image";
import type { CSSProperties } from "react";

import { mapTheme } from "../map-themes";
import { mapHeroImage } from "../playlist-data";
import { boardHref, recordsHref, timerMissionId } from "../timer-view";
import {
	RecordsLink,
	type RecordsShared,
	RunTime,
	TrackChip,
} from "./records-parts";
import { ROBOT_KIND_LABELS, robotIcon } from "./robot-dossier";
import { formatNumber } from "./shared";

const DIFFICULTY_LABELS: Record<string, string> = {
	advanced: "Advanced",
	expert: "Expert",
	intermediate: "Intermediate",
	nightmare: "Nightmare",
	normal: "Normal",
};

const DIFFICULTY_PIPS: Record<string, number> = {
	advanced: 3,
	expert: 4,
	intermediate: 2,
	nightmare: 5,
	normal: 1,
};

interface ProfileMission {
	difficulty: string;
	id: string;
	name: string;
	popfile: string;
	waves: number;
}

function missionsOf(mapId: string): ProfileMission[] {
	return [...MVM_MISSIONS, ...WORKSHOP_MISSIONS]
		.filter((mission) => mission.mapId === mapId)
		.map((mission) => ({
			difficulty: mission.difficulty,
			id: mission.id,
			name: mission.name,
			popfile: mission.popfile,
			waves: mission.waves,
		}));
}

export function RecordsMap({
	mapId,
	shared,
}: {
	mapId: string;
	shared: RecordsShared;
}) {
	const map = findMapById(mapId);
	const workshop = WORKSHOP_MAPS.find((entry) => entry.id === mapId);
	const label = map?.label ?? workshop?.label ?? mapId;
	const theme = mapTheme(mapId);
	const missions = missionsOf(mapId);
	const summaries = shared.index.data?.missions ?? [];
	const boardsOf = (popfile: string) => {
		const id = timerMissionId(popfile);
		return summaries.filter((entry) => entry.missionId === id);
	};

	// Every robot the map sends, across its missions, toughest first.
	const robotIds = new Set<string>();
	for (const mission of missions) {
		for (const { robot } of robotsOfMission(mission.id)) {
			robotIds.add(robot.id);
		}
	}
	const kindOrder = ["boss", "giant", "tank", "robot", "support"];
	const robots = MVM_ROBOTS.filter((robot) => robotIds.has(robot.id)).sort(
		(a, b) =>
			kindOrder.indexOf(a.kind) - kindOrder.indexOf(b.kind) ||
			b.health - a.health
	);
	const bounties = missions.flatMap((mission) => bountiesOfMission(mission.id));
	const records = summaries
		.filter((entry) =>
			missions.some(
				(mission) => timerMissionId(mission.popfile) === entry.missionId
			)
		)
		.filter((entry) => entry.record);
	const waves = missions.reduce((sum, mission) => sum + mission.waves, 0);

	const style = {
		"--map-accent": theme.accent,
		"--map-deep": theme.deep,
		"--map-glow": theme.glow,
		"--map-ink": theme.ink,
		"--map-panel": theme.panel,
		"--map-texture": theme.texture,
	} as CSSProperties;

	return (
		<article className="mp" data-map={mapId} style={style}>
			<nav aria-label="Records" className="rc-crumbs mp-crumbs">
				<RecordsLink
					href={recordsHref({
						kind: "hub",
						period: "all",
						track: null,
						view: "missions",
					})}
				>
					Records
				</RecordsLink>
				<span aria-hidden="true">/</span>
				<span>{label}</span>
			</nav>

			{/* ---------- The place ---------- */}
			<header className="mp-hero">
				<Image
					alt=""
					className="mp-hero__photo"
					fill
					priority
					sizes="100vw"
					src={workshop?.image ?? mapHeroImage(mapId)}
				/>
				<span aria-hidden="true" className="mp-hero__shade" />
				<div className="mp-hero__text">
					<p className="mp-hero__kicker">{theme.kicker}</p>
					<h2>{label}</h2>
					<p className="mp-hero__scene">{theme.scene}</p>
					<ul aria-label={`${label} by the numbers`} className="mp-facts">
						<li>
							<b>{missions.length}</b>
							<span>{missions.length === 1 ? "mission" : "missions"}</span>
						</li>
						<li>
							<b>{waves}</b>
							<span>{waves === 1 ? "wave" : "waves"}</span>
						</li>
						<li>
							<b>{robots.length}</b>
							<span>robot types</span>
						</li>
						<li>
							<b>{records.length}</b>
							<span>records set</span>
						</li>
					</ul>
				</div>
			</header>

			<div className="mp-body">
				{/* ---------- Missions ---------- */}
				<section aria-labelledby="mp-missions" className="mp-section">
					<h3 className="mp-title" id="mp-missions">
						Missions
						{map?.threat ? <small>{map.threat}</small> : null}
					</h3>
					<ol className="mp-missions">
						{missions.map((mission) => {
							const boards = boardsOf(mission.popfile);
							const full = boards.find((entry) => entry.track === "mission");
							const best: TimerMissionSummary | undefined = full ?? boards[0];
							const record = best?.record ?? null;
							return (
								<li key={mission.id}>
									<RecordsLink
										className="mp-mission"
										href={boardHref(
											timerMissionId(mission.popfile),
											best?.track ?? "mission"
										)}
									>
										<span className="mp-mission__head">
											<span
												aria-label={`${DIFFICULTY_LABELS[mission.difficulty] ?? mission.difficulty}`}
												className="mp-pips"
												data-level={DIFFICULTY_PIPS[mission.difficulty] ?? 1}
											>
												{Array.from({ length: 5 }, (_, pip) => (
													// biome-ignore lint/suspicious/noArrayIndexKey: fixed pips
													<i
														data-on={
															pip < (DIFFICULTY_PIPS[mission.difficulty] ?? 1)
														}
														key={pip}
													/>
												))}
											</span>
											<small>
												{DIFFICULTY_LABELS[mission.difficulty] ??
													mission.difficulty}{" "}
												· {mission.waves}{" "}
												{mission.waves === 1 ? "wave" : "waves"}
											</small>
										</span>
										<b className="mp-mission__name">{mission.name}</b>
										<span className="mp-mission__times">
											<span>
												<small>World record</small>
												{record ? (
													<RunTime ms={record.timeMs} />
												) : (
													<em>Open</em>
												)}
											</span>
											<span>
												<small>Your best</small>
												{best?.you ? (
													<RunTime ms={best.you.timeMs} />
												) : (
													<em>No time</em>
												)}
											</span>
										</span>
										{boards.length > 1 ? (
											<span className="mp-mission__tracks">
												{boards.map((entry) => (
													<TrackChip key={entry.track} track={entry.track} />
												))}
											</span>
										) : null}
									</RecordsLink>
								</li>
							);
						})}
					</ol>
				</section>

				{/* ---------- Robots ---------- */}
				{robots.length > 0 ? (
					<section aria-labelledby="mp-robots" className="mp-section">
						<h3 className="mp-title" id="mp-robots">
							Who walks here
							<small>Read from the map's own mission files</small>
						</h3>
						<ul className="mp-robots">
							{robots.map((robot) => (
								<li data-kind={robot.kind} key={robot.id}>
									{/* biome-ignore lint/performance/noImgElement: small local icon */}
									<img alt="" height={48} src={robotIcon(robot)} width={48} />
									<span>
										<b>{robot.name}</b>
										<small>
											{ROBOT_KIND_LABELS[robot.kind]}
											{robot.health > 0
												? ` · ${formatNumber(robot.health)} HP`
												: ""}
										</small>
									</span>
								</li>
							))}
						</ul>
					</section>
				) : null}

				{/* ---------- Bounties ---------- */}
				{bounties.length > 0 ? (
					<section aria-labelledby="mp-bounties" className="mp-section">
						<h3 className="mp-title" id="mp-bounties">
							Bounties posted here
							<small>{bounties.length} contracts</small>
						</h3>
						<ul className="mp-bounties">
							{bounties.map((bounty) => {
								const robot = MVM_ROBOTS.find((r) => r.id === bounty.robotId);
								const mission = missions.find(
									(m) => m.popfile === bounty.mission
								);
								return (
									<li data-tier={bounty.tier} key={bounty.id}>
										{robot ? (
											// biome-ignore lint/performance/noImgElement: small local icon
											<img
												alt=""
												height={44}
												src={robotIcon(robot)}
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
				) : null}
			</div>
		</article>
	);
}
