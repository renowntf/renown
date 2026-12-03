"use client";

// The end screen of a run, in the manner of TF2's Mann vs. Machine loot
// screen: the squad's shared objectives are stamped one by one, the
// completion bonus is paid, then every merc's crates open in turn, with the
// reader last. It plays once by itself; "Show all" skips to the end.

import type { RunDebrief, RunSession } from "@renown/game-data";
import { debriefBonusRolls, findMapById } from "@renown/game-data";
import Image from "next/image";
import { useMemo } from "react";

import { DebriefTaunts, useVictoryTaunt } from "../lobby/debrief-taunts";
import { mapHeroImage } from "../playlist-data";
import { ShareBar } from "../share-bar";
import { debriefLineup } from "../squad/lineup-data";
import { SquadLineup } from "../squad/squad-lineup";
import { runSharePath, runShareText } from "./match-result";
import { DIFFICULTY_NAMES, missionName } from "./run-debrief-looks";
import { MercRow } from "./run-debrief-merc-row";
import { useDebriefReveal } from "./run-debrief-reveal";
import { DebriefBonus, YourTake } from "./run-debrief-sections";
import { formatDuration, Stars } from "./shared";

export function RunDebriefView({
	debrief,
	run,
}: {
	debrief: RunDebrief;
	run: RunSession;
}) {
	const { done, isShown, latest, order, showAll } = useDebriefReveal(debrief);

	const won = run.completed;
	const mapLabel = findMapById(run.mapId)?.label ?? run.mapId;
	const difficulty = debrief.difficulty
		? DIFFICULTY_NAMES[debrief.difficulty]
		: null;
	const rolls = debriefBonusRolls(debrief);
	const reader = order.find((merc) => merc.you) ?? null;
	const lootSlots = Math.max(4, ...order.map((merc) => merc.drops.length));
	// The squad on stage in their class models, before the loot.
	const lineup = useMemo(() => debriefLineup(debrief), [debrief]);
	// You can taunt here as in the lobby, and on a win your merc plays its
	// victory pose by itself.
	const me = lineup.find((merc) => merc.you);
	const myKey = me?.key ?? null;
	const myClass = me?.classId ?? null;
	const victory = useVictoryTaunt(myKey, won, myClass);
	// The debrief sits at a signed-in address: share the mission's board.
	const title = missionName(run, mapLabel);
	const sharePath = runSharePath(run);

	return (
		<section
			aria-label="Mission debrief"
			className="rn-paper db"
			data-done={done}
			data-result={won ? "won" : "lost"}
			data-testid="run-debrief"
		>
			<header className="db-head">
				<div className="db-head__shot">
					<div className="db-head__photo">
						<Image
							alt=""
							fill
							priority
							sizes="(max-width: 640px) 100vw, 360px"
							src={mapHeroImage(run.mapId)}
						/>
					</div>
					<span className="rn-stamp db-verdict">
						{won ? "Mission complete" : "Mission failed"}
					</span>
				</div>
				<div className="db-head__text">
					<p className="rn-eyebrow">
						{run.mode === "expedition" ? "Expedition" : "Mission"}
					</p>
					<h1>{title}</h1>
					<p className="db-head__meta">
						{difficulty ? (
							<span className="db-diff" data-difficulty={debrief.difficulty}>
								{difficulty}
							</span>
						) : null}
						<span>{mapLabel}</span>
						<span>{formatDuration(run.durationSeconds)}</span>
						<span>Wave {run.wave}</span>
					</p>
					<div className="db-head__stars">
						<Stars stars={run.stars} />
						<b>{run.stars} of 5 stars</b>
					</div>
					{sharePath ? (
						<ShareBar
							className="sh-spot--sheet"
							compact
							path={sharePath}
							text={runShareText(
								run,
								difficulty && title !== mapLabel
									? `${title} (${difficulty})`
									: title,
								findMapById(run.mapId) ? mapLabel : null
							)}
							title={`${title} on Renown`}
						/>
					) : null}
				</div>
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
			</header>

			<SquadLineup
				caption="The squad"
				celebrate={won}
				label="The squad that played this run"
				mercs={lineup}
				variant="debrief"
				victory={victory}
			/>
			{myKey ? <DebriefTaunts classId={myClass} mercKey={myKey} /> : null}

			<DebriefBonus
				debrief={debrief}
				difficulty={difficulty}
				isShown={isShown}
			/>

			<section aria-labelledby="db-squad" className="db-squad">
				<div className="db-title">
					<h2 id="db-squad">Squad loot</h2>
					{rolls > 0 ? (
						<p>
							{rolls} bonus {rolls === 1 ? "roll" : "rolls"} from objectives
						</p>
					) : null}
				</div>
				<ol className="db-rows">
					{order.map((merc, mercIndex) => (
						<MercRow
							debrief={debrief}
							isShown={isShown}
							key={merc.playerId}
							latest={latest}
							merc={merc}
							mercIndex={mercIndex}
							slots={lootSlots}
						/>
					))}
				</ol>
			</section>

			{reader ? (
				<YourTake
					debrief={debrief}
					reader={reader}
					shown={isShown({ kind: "you" })}
				/>
			) : null}
		</section>
	);
}
