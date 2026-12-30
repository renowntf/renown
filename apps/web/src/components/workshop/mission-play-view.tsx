// Playing a shared mission on a Renown server, as the API's answer makes it:
// the start button, the server on its way, the way in, or why not.

import type {
	PlayerMissionPlayAnswer,
	PlayerMissionRun,
} from "@renown/game-data";
import type { Route } from "next";
import Link from "next/link";

import { sharedMissionHref } from "@/lib/workshop-links";

import { GameLink } from "../game-link";
import { runWords, WORTH_NOTHING } from "./mission-play-words";

export interface PlayActions {
	busy: boolean;
	onStart: () => void;
	onStop: () => void;
}

function RunNow({
	actions,
	run,
}: Readonly<{ actions: PlayActions; run: PlayerMissionRun }>) {
	return (
		<>
			<p role="status">{runWords(run)}</p>
			{run.connectAddress || run.canStop ? (
				<div className="ws-actions">
					{run.connectAddress ? (
						<GameLink
							address={run.connectAddress}
							className="rn-btn rn-btn--go"
							testId="mission-join"
						>
							Join
						</GameLink>
					) : null}
					{run.canStop ? (
						<button
							className="rn-btn"
							data-testid="mission-stop"
							disabled={actions.busy}
							onClick={actions.onStop}
							type="button"
						>
							Stop the mission
						</button>
					) : null}
				</div>
			) : null}
		</>
	);
}

function OtherRun({ missionId }: Readonly<{ missionId: string }>) {
	return (
		<>
			<p role="status">
				Your party has another workshop mission on a server right now.
			</p>
			<div className="ws-actions">
				<Link className="rn-btn" href={sharedMissionHref(missionId) as Route}>
					Open that mission
				</Link>
			</div>
		</>
	);
}

/** The button, or why there is none. */
function StartNow({
	actions,
	answer: { blocked, free },
}: Readonly<{ actions: PlayActions; answer: PlayerMissionPlayAnswer }>) {
	if (blocked || !free) {
		return (
			<p data-testid="mission-blocked" role="status">
				{blocked ??
					"No server is free right now. The start button shows here once one is."}
			</p>
		);
	}
	return (
		<div className="ws-actions">
			<button
				className="rn-btn rn-btn--go"
				data-testid="mission-start"
				disabled={actions.busy}
				onClick={actions.onStart}
				type="button"
			>
				Play on a Renown server
			</button>
		</div>
	);
}

export function MissionPlayBody({
	actions,
	answer,
	id,
}: Readonly<{
	actions: PlayActions;
	answer: PlayerMissionPlayAnswer;
	id: string;
}>) {
	const { run } = answer;
	if (run && run.state !== "ended") {
		return run.missionId === id ? (
			<RunNow actions={actions} run={run} />
		) : (
			<OtherRun missionId={run.missionId} />
		);
	}
	return (
		<>
			{run?.missionId === id ? <p role="status">{runWords(run)}</p> : null}
			<p>
				A Renown server plays this mission for you and your party.{" "}
				{WORTH_NOTHING}
			</p>
			<StartNow actions={actions} answer={answer} />
		</>
	);
}
