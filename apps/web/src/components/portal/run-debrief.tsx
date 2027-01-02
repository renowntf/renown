"use client";

// The end screen of a run, in the manner of TF2's Mann vs. Machine loot
// screen: the squad stands on the run's own map, live in 3D as in the lobby,
// then the squad's shared objectives are stamped one by one, the completion
// bonus is paid, and every merc's crates burst in turn on the Mann Up loot
// panel (run-debrief-mannup.tsx), with the reader last, then the robot
// heads the squad picked up (run-debrief-heads.tsx), and last your TF2 MvM
// scoreboard of the run (run-scoreboard.tsx).
// It plays once by itself; "Show all" skips to the end.

import type {
	CanteenUse,
	MatchSquadMerc,
	RunDebrief,
	RunSession,
} from "@renown/game-data";
import {
	aotMissionSide,
	debriefBonusRolls,
	findMapById,
	runAfkText,
} from "@renown/game-data";
import Image from "next/image";
import { useMemo } from "react";
import { mercTeam } from "../class-mark-rules";
import { DebriefTaunts, useVictoryTaunts } from "../lobby/debrief-taunts";
import { MapBackdrop } from "../lobby/map-backdrop";
import { mapHeroImage } from "../playlist-data";
import { ShareBar } from "../share-bar";
import { debriefLineup } from "../squad/lineup-data";
import { SquadLineup } from "../squad/squad-lineup";
import { AotTags } from "./aot-tags";
import { CanteenPanel } from "./canteens";
import { MapLink } from "./map-link";
import { runShareText, useRunSharePath } from "./match-result";
import { usePostMatchLineup } from "./post-match-parts";
import { DebriefHeads } from "./run-debrief-heads";
import { DIFFICULTY_NAMES, missionName } from "./run-debrief-looks";
import { MannUpLoot } from "./run-debrief-mannup";
import { useDebriefReveal } from "./run-debrief-reveal";
import { DebriefBonus, YourTake } from "./run-debrief-sections";
import { RunScoreboardPanel } from "./run-scoreboard";
import { formatDuration, Stars } from "./shared";

import "../../styles/debrief.css";

function verdictOf(expedition: boolean, won: boolean): string {
	if (expedition) {
		return "Expedition complete";
	}
	return won ? "Mission complete" : "Mission failed";
}

export function RunDebriefView({
	bots,
	debrief,
	mates,
	run,
	runId = null,
}: {
	/** The bots' canteens of the run. */
	bots?: CanteenUse;
	debrief: RunDebrief;
	/** Everyone who played the run, for their canteens. */
	mates?: readonly MatchSquadMerc[];
	run: RunSession;
	/** The API's run number from the link: the lobby's ready marks show on
	 * the name plates while this is the player's latest run. */
	runId?: string | null;
}) {
	const { done, isShown, latest, order, showAll } = useDebriefReveal(debrief);

	// An Expedition cannot be lost: however it ends, it is complete and the
	// squad takes its loot. Only a mission can fail.
	const expedition = run.mode === "expedition";
	const won = expedition || run.completed;
	const mapLabel = findMapById(run.mapId)?.label ?? run.mapId;
	const difficulty = debrief.difficulty
		? DIFFICULTY_NAMES[debrief.difficulty]
		: null;
	const rolls = debriefBonusRolls(debrief);
	const team = mercTeam(run);
	const reader = order.find((merc) => merc.you) ?? null;
	// The squad on stage in their class models, before the loot.
	const squad = useMemo(() => debriefLineup(debrief), [debrief]);
	// The lobby's ready marks show on the name plates (post-match-parts.tsx).
	const lineup = usePostMatchLineup(squad, runId);
	// You can taunt here as in the lobby, and on a win every merc plays
	// their victory pose by itself.
	const me = lineup.find((merc) => merc.you);
	const myKey = me?.key ?? null;
	const myClass = me?.classId ?? null;
	const victory = useVictoryTaunts(lineup, won);
	// The debrief sits at a signed-in address: share the mission's board,
	// while that board has rows (board-gate.tsx).
	const title = missionName(run, mapLabel);
	const sharePath = useRunSharePath(run);

	const share = sharePath
		? {
				path: sharePath,
				text: runShareText(
					run,
					difficulty && title !== mapLabel ? `${title} (${difficulty})` : title,
					findMapById(run.mapId) ? mapLabel : null
				),
				title: `${title} on Renown`,
			}
		: null;
	return (
		<section
			aria-label="Mission debrief"
			className="db"
			data-done={done}
			data-result={won ? "won" : "lost"}
			data-testid="run-debrief"
		>
			{/* The first screen, as the lobby: the run's map, live in 3D, from
			    edge to edge, and the squad standing on its ground. The map's
			    photograph stays when there is no 3D map (MapBackdrop). */}
			<div className="db-scene">
				<div aria-hidden="true" className="db-scene__map">
					<Image
						alt=""
						fill
						priority
						sizes="100vw"
						src={mapHeroImage(run.mapId)}
					/>
					<MapBackdrop mapId={run.mapId} missionId={run.id} />
				</div>
				<header className="rn-paper db-head">
					<span className="rn-stamp db-verdict">
						{verdictOf(expedition, won)}
					</span>
					<div className="db-head__text">
						<p className="rn-eyebrow">
							{expedition ? "Expedition" : "Mission"}
						</p>
						<h1>{title}</h1>
						<p className="db-head__meta">
							<AotTags side={aotMissionSide(run)} />
							{difficulty ? (
								<span className="db-diff" data-difficulty={debrief.difficulty}>
									{difficulty}
								</span>
							) : null}
							<span>
								<MapLink fallback={mapLabel} mapId={run.mapId} />
							</span>
							{run.durationSeconds > 0 ? (
								<span>{formatDuration(run.durationSeconds)}</span>
							) : null}
							<span>Wave {run.wave}</span>
							{run.afk ? <span>{runAfkText(run.afk, "you")}</span> : null}
						</p>
						<div className="db-head__stars">
							<Stars stars={run.stars} />
							<b>{run.stars} of 5 stars</b>
						</div>
						{share ? (
							<ShareBar className="sh-spot--sheet" compact {...share} />
						) : null}
					</div>
				</header>
				{done ? null : (
					<button
						className="rn-btn rn-btn--sm db-skip"
						data-sound="click"
						onClick={showAll}
						type="button"
					>
						Show all
					</button>
				)}

				<SquadLineup
					celebrate={won}
					label="The squad that played this run"
					mercs={lineup}
					variant="debrief"
					victory={victory}
				/>
				{myKey ? <DebriefTaunts classId={myClass} mercKey={myKey} /> : null}
			</div>

			{/* Under the first screen, the report on paper: objectives, the
			    bonus, every merc's crates, your take and your scoreboard. */}
			<div className="rn-paper db-sheet">
				{/* On a phone the share row stands here: on the header plate it
				    pushed the squad under the next match's plate. */}
				{share ? (
					<ShareBar className="sh-spot--under" compact {...share} />
				) : null}
				<DebriefBonus
					debrief={debrief}
					difficulty={difficulty}
					isShown={isShown}
				/>

				<MannUpLoot
					done={done}
					expedition={expedition}
					isShown={isShown}
					latest={latest}
					order={order}
					pass={debrief.pass}
					rolls={rolls}
					team={team}
				/>

				<DebriefHeads
					reader={reader}
					shown={done || isShown({ kind: "you" })}
					squad={order}
					team={team}
				/>

				{reader ? (
					<YourTake
						debrief={debrief}
						reader={reader}
						shown={isShown({ kind: "you" })}
					/>
				) : null}

				{/* Your TF2 MvM scoreboard of this run, once the loot is all
				    shown; runs from before it carry none and show nothing. */}
				{done ? <RunScoreboardPanel scoreboard={run.scoreboard} /> : null}
				{done ? <CanteenPanel bots={bots} run={run} squad={mates} /> : null}
			</div>
		</section>
	);
}
