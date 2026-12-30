"use client";

// A shared mission as everyone sees it: every wave's bar, the robot picked on
// one of them in 3D, the .pop file and the ways to pass the page on. The
// server draws all of it, the words and the bars included.

import {
	PLAYER_MISSION_MAPS,
	playerMissionTotals,
	type SharedPlayerMission,
} from "@renown/game-data";
import type { Route } from "next";
import Link from "next/link";
import { useState } from "react";

import { WORKSHOP_HREF } from "@/lib/site-links";
import { sharedMissionHref } from "@/lib/workshop-links";

import { DownloadButton } from "../download-button";
import { ShareBar } from "../share-bar";
import { downloadProblem } from "./mission-finish";
import { MissionPlay } from "./mission-play";
import { MissionTakedown } from "./mission-takedown";
import { PopfileHelp } from "./popfile-help";
import { RobotShow, shownRobot, tankHealthIn, WaveBar } from "./wave-preview";
import { downloadPopfile } from "./workshop-api";

export function SharedMission({ shared }: { shared: SharedPlayerMission }) {
	const { id, maker, mission } = shared;
	const [picked, setPicked] = useState<string | null>(null);
	const robot = shownRobot(mission.waves, picked);
	const totals = playerMissionTotals(mission);
	const map = PLAYER_MISSION_MAPS.find((entry) => entry.id === mission.map);
	return (
		<article className="ws">
			<header className="ws-head">
				<p className="ws-save">
					{map?.label ?? mission.map}, made by <b>{maker.name}</b>
				</p>
				<h1>{mission.title}</h1>
				{mission.description ? (
					<p className="ws-about">{mission.description}</p>
				) : null}
			</header>
			<MissionPlay id={id} title={mission.title} />
			<div className="ws-wave">
				{robot ? (
					<section aria-label="Robot" className="ws-preview">
						<RobotShow health={tankHealthIn(mission.waves)} robot={robot} />
					</section>
				) : null}
				<section
					aria-label="Waves"
					className="rn-paper ws-paper ws-wave__squads"
				>
					<p className="ws-note">
						{totals.robots.toLocaleString("en-US")} robots.{" "}
						{mission.startingCurrency.toLocaleString("en-US")} credits to start
						with, {totals.currency.toLocaleString("en-US")} in all.
					</p>
					{mission.waves.map((wave, index) => (
						// biome-ignore lint/suspicious/noArrayIndexKey: a wave is its number
						<div className="ws-bar" key={index}>
							<h2>
								Wave {index + 1}{" "}
								<small>{wave.currency.toLocaleString("en-US")} credits</small>
							</h2>
							<WaveBar
								label={`Robots of wave ${index + 1}`}
								onPick={setPicked}
								picked={robot?.id ?? null}
								wave={wave}
							/>
						</div>
					))}
				</section>
			</div>
			<section aria-label="Take it along" className="rn-paper ws-paper">
				<div className="ws-actions">
					<DownloadButton
						className="rn-btn rn-btn--go"
						label="Download .pop"
						onDownload={(report) =>
							downloadPopfile({ id, mission, own: false }, report)
						}
						onError={downloadProblem}
					/>
					<Link className="rn-btn" href={WORKSHOP_HREF as Route}>
						Make your own
					</Link>
				</div>
				<ShareBar
					path={sharedMissionHref(id)}
					text={`${mission.title}, a Mann vs. Machine mission by ${maker.name}`}
					title={mission.title}
				/>
				<PopfileHelp mission={mission} />
			</section>
			<MissionTakedown down={false} id={id} />
		</article>
	);
}

/** The API did not answer: the mission may well be there. */
export function SharedMissionAway() {
	return (
		<div className="ws">
			<section className="rn-paper ws-paper" role="alert">
				<h1>The workshop did not answer</h1>
				<p>Load the page again in a moment.</p>
			</section>
		</div>
	);
}

/** An address nobody shares: never there, taken back, or taken down. */
export function NoSharedMission({ id }: { id: string }) {
	return (
		<div className="ws">
			<section className="rn-paper ws-paper">
				<h1>This mission is not here</h1>
				<p>Its maker does not share it any more, or the link is not whole.</p>
				<div className="ws-actions">
					<Link className="rn-btn" href={WORKSHOP_HREF as Route}>
						Open the workshop
					</Link>
				</div>
			</section>
			<MissionTakedown down id={id} />
		</div>
	);
}
