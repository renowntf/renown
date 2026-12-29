"use client";

// The maker's missions, last changed first, and the way to a new one.

import {
	type OwnPlayerMission,
	PLAYER_MISSION_LIMITS,
	PLAYER_MISSION_MAPS,
	playerMissionTotals,
} from "@renown/game-data";
import type { Route } from "next";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";

import { missionEditHref, newMissionId } from "@/lib/workshop-links";

import { shownRobot, WorkshopHead } from "./wave-preview";
import { type Loaded, loadOwnMissions } from "./workshop-api";
import { WorkshopSignIn } from "./workshop-sign-in";

const MOST = PLAYER_MISSION_LIMITS.perAccount;

function stateOf({ shared, takenDown }: OwnPlayerMission): string {
	if (takenDown) {
		return "Taken down";
	}
	if (!shared) {
		return "Draft";
	}
	return shared.current ? "Shared" : "Shared, with newer changes";
}

function MissionRow({ own }: { own: OwnPlayerMission }) {
	const { id, mission } = own;
	const robot = shownRobot(mission.waves, null);
	const waves = mission.waves.length;
	const { robots } = playerMissionTotals(mission);
	const map = PLAYER_MISSION_MAPS.find((entry) => entry.id === mission.map);
	return (
		<li>
			<Link className="ws-row" href={missionEditHref(id) as Route}>
				<span className="ws-squad__plate" data-kind={robot?.robot.kind}>
					{robot ? <WorkshopHead robot={robot} size={48} /> : null}
				</span>
				<span>
					<b>{mission.title || "No name yet"}</b>
					<small>
						{map?.label ?? mission.map} · {waves}{" "}
						{waves === 1 ? "wave" : "waves"} · {robots.toLocaleString("en-US")}{" "}
						robots
					</small>
				</span>
				<em>{stateOf(own)}</em>
			</Link>
		</li>
	);
}

function MissionList({ missions }: { missions: OwnPlayerMission[] }) {
	const router = useRouter();
	const full = missions.length >= MOST;
	return (
		<section className="rn-paper ws-paper">
			<div className="ws-actions">
				<button
					className="rn-btn rn-btn--go"
					disabled={full}
					onClick={() => router.push(missionEditHref(newMissionId()) as Route)}
					type="button"
				>
					Make a mission
				</button>
				<span className="ws-note">
					{full
						? `You have ${MOST} missions, the most you can keep. Delete one to make another.`
						: `${missions.length} of ${MOST} missions`}
				</span>
			</div>
			{missions.length > 0 ? (
				<ul className="ws-list">
					{missions.map((own) => (
						<MissionRow key={own.id} own={own} />
					))}
				</ul>
			) : (
				<p>
					Nothing here yet. A new mission starts with one wave of Scouts on
					Decoy.
				</p>
			)}
		</section>
	);
}

export function WorkshopHome() {
	const [answer, setAnswer] = useState<Loaded<OwnPlayerMission[]> | null>(null);
	const load = useCallback(() => {
		setAnswer(null);
		loadOwnMissions().then(setAnswer);
	}, []);
	useEffect(load, [load]);
	return (
		<div className="ws">
			<header className="ws-head">
				<h1>Mission workshop</h1>
				<p className="ws-save">
					Make a Mann vs. Machine mission, share it, or play it on your own
					server.
				</p>
			</header>
			{answer === null ? (
				<p className="ws-save" role="status">
					Getting your missions...
				</p>
			) : null}
			{answer?.kind === "signed-out" ? <WorkshopSignIn /> : null}
			{answer?.kind === "loaded" ? (
				<MissionList missions={answer.value} />
			) : null}
			{answer?.kind === "failed" || answer?.kind === "missing" ? (
				<div className="rn-paper ws-paper" role="alert">
					<p>Your missions did not load. They are still saved.</p>
					<button className="rn-btn" onClick={load} type="button">
						Try again
					</button>
				</div>
			) : null}
		</div>
	);
}
