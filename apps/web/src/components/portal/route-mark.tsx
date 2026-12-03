"use client";

// How the chosen site is scored, drawn under the mission board: stars for a
// mission, an expedition or a Gauntlet run, one tile per wave for a route,
// the points or legs for Raid and Escort.

import type { PlaylistEntry, PlaylistId } from "@renown/game-data";

import {
	entryObjective,
	GAUNTLET_STARS_RULE,
	objectiveRoute,
} from "../objective-rules";
import { RouteTiles } from "./route-tiles";
import { Glyph } from "./shared";

const FIVE = [1, 2, 3, 4, 5];
const MAX_WAVE_TILES = 10;

/** How the chosen site is scored, drawn: stars for a mission or an
 * expedition, one tile per wave for a route. The sentence stays as the label
 * for screen readers. */
export function RouteMark({
	entry,
	playlistId,
	rule,
}: {
	entry: PlaylistEntry;
	playlistId: PlaylistId;
	rule: { label: string; text: string };
}) {
	const objective = objectiveRoute(playlistId, entry);
	if (objective) {
		return (
			<RouteTiles
				ends={objective.ends}
				label={rule.text}
				tiles={objective.steps.map((step) => ({ content: step, key: step }))}
			/>
		);
	}
	if (entry.mode === "expedition") {
		// Gauntlet: a star per 5 waves cleared; Expeditions: per 10 survived.
		const gauntlet = entryObjective(entry) === "gauntlet";
		const step = gauntlet ? GAUNTLET_STARS_RULE.wavesPerStar : 10;
		return (
			<div aria-label={rule.text} className="pl-stars" role="img">
				<span className="pl-stars__row">
					{FIVE.map((star) => (
						<span key={star}>
							<Glyph name="star" />
							<i>{star * step}</i>
						</span>
					))}
				</span>
				<span className="pl-stars__ends">
					<b>{gauntlet ? GAUNTLET_STARS_RULE.ends : "Waves survived"}</b>
				</span>
			</div>
		);
	}
	if (playlistId === "missions" && entry.waves) {
		return (
			<div aria-label={rule.text} className="pl-stars is-climb" role="img">
				<span className="pl-stars__row">
					{FIVE.map((star) => (
						<span key={star}>
							<Glyph name="star" />
						</span>
					))}
				</span>
			</div>
		);
	}
	const first = entry.waves && entry.startWave > 1 ? entry.startWave : 1;
	const count = entry.waves ? entry.waves - first + 1 : 0;
	if (count < 1 || count > MAX_WAVE_TILES) {
		return <p>{rule.text}</p>;
	}
	const withBoss = first > 1;
	const tiles = Array.from({ length: count }, (_, index) => {
		const boss = withBoss && index === count - 1;
		return {
			boss,
			content: boss ? <Glyph name="elite" /> : first + index,
			key: String(first + index),
		};
	});
	return (
		<RouteTiles
			ends={[
				count === 1 ? "1 wave" : `${count} waves`,
				...(withBoss ? ["Boss wave"] : []),
			]}
			label={rule.text}
			tiles={tiles}
		/>
	);
}
