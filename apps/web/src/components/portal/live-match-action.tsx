"use client";

// What stands where Find a game was while the merc is in a match: the
// match's slip (the mission, its map and the wave) and one big
// button to the live match page (/live). Queueing again waits for the match
// to end; the post-match card takes it from there.

import type { LiveMatch } from "@renown/game-data";
import {
	aotMissionSide,
	ENDLESS_SURVIVAL_LABEL,
	findMapById,
	isEndlessSurvival,
	liveMatchNow,
} from "@renown/game-data";

import { LIVE_LOST_AFTER_MS } from "../use-live-match";
import { AotTags } from "./aot-tags";
import { isDeployed, peopleIn, yourStanding } from "./live-standing";

/** The slip's middle line: where the match is now, or, while the player is
 * in the server but not playing yet, what they are doing. */
export function liveMatchLine(match: LiveMatch, now: number): string {
	const age = liveMatchNow(match, now) - Date.parse(match.updatedAt);
	if (age > LIVE_LOST_AFTER_MS) {
		return "Signal lost";
	}
	const standing = yourStanding(match);
	if (standing) {
		return standing;
	}
	if (match.phase === "won") {
		return "Mission complete";
	}
	if (isEndlessSurvival(match)) {
		return ENDLESS_SURVIVAL_LABEL;
	}
	const wave = match.waves
		? `Wave ${match.wave} of ${match.waves}`
		: `Wave ${match.wave}`;
	if (match.phase === "lost") {
		return `${wave} lost`;
	}
	if (match.phase === "setup") {
		return `${wave}, getting ready`;
	}
	return wave;
}

function deployedLine(mercs: number): string {
	if (mercs === 0) {
		return "No mercs deployed yet";
	}
	return mercs === 1 ? "1 merc deployed" : `${mercs} mercs deployed`;
}

export function LiveMatchAction({
	match,
	now,
	onOpenLive,
}: {
	match: LiveMatch;
	now: number;
	/** Opens the live match page (/live). */
	onOpenLive: () => void;
}) {
	const line = liveMatchLine(match, now);
	const map = findMapById(match.mapId)?.label || "";
	// A match without a mission title (an older API) is named by its map.
	const where =
		match.missionTitle.length === 0
			? map
			: map.length > 0 && map !== match.missionTitle
				? `${match.missionTitle} on ${map}`
				: match.missionTitle;
	// People on the team: one still joining is not deployed yet.
	const mercs = peopleIn(match.players.filter(isDeployed));
	return (
		<div className="pt-queue pl-go" data-testid="play-action">
			<div className="is-live pt-stage" data-testid="your-match">
				<p className="sr-only" role="status">
					{`You are in a match: ${where}, ${line}.`}
				</p>
				<b aria-hidden="true">Your match</b>
				<span aria-hidden="true">{line}</span>
				<small aria-hidden="true">{where}</small>
				<AotTags side={aotMissionSide(match)} size="sm" />
			</div>
			<button
				className="rn-btn rn-btn--red rn-btn--xl"
				data-testid="live-match-button"
				onClick={onOpenLive}
				type="button"
			>
				Live match
				<small>{deployedLine(mercs)}</small>
			</button>
		</div>
	);
}
