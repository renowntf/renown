// Every level a merc has, side by side over the achievements: the
// Collector's Book level, then career, season, class mastery and coins.

import type { PortalSnapshot } from "@renown/game-data";
import {
	ACHIEVEMENT_COIN_COUNT,
	CASUAL_LEVEL_COUNT,
	CLASS_MASTERY,
	MASTERY_RANKS,
} from "@renown/game-data";

import type { RobotLogMap } from "../use-robot-log";
import { masteryOf } from "./class-mastery";
import { buildCollectorBook } from "./collector-book";
import { CollectorLevelCard } from "./collector-book-level";
import type { TokenInventory } from "./items-view";
import { formatNumber } from "./shared";

import "../../styles/levels.css";

/** Every level a merc has, side by side: career, season, collector, class
 * mastery and achievement coins. */
export function LevelsStrip({
	authenticated,
	coins,
	inventory,
	log,
	snapshot,
}: {
	authenticated: boolean;
	coins: number;
	inventory: TokenInventory;
	log: RobotLogMap | null;
	snapshot: PortalSnapshot;
}) {
	const book = buildCollectorBook(snapshot, inventory, authenticated, log);
	const masters = CLASS_MASTERY.filter(
		(entry) =>
			masteryOf(snapshot, authenticated, entry.id).rank >= MASTERY_RANKS.length
	).length;
	const ranks = CLASS_MASTERY.reduce(
		(sum, entry) => sum + masteryOf(snapshot, authenticated, entry.id).rank,
		0
	);
	const career = authenticated ? snapshot.progression.careerLevel : 0;
	const season = authenticated ? snapshot.progression.seasonLevel : 0;
	const levels = [
		{
			id: "career",
			label: "Career level",
			line: `of ${CASUAL_LEVEL_COUNT}`,
			value: career,
		},
		{
			id: "season",
			label: "Season level",
			line: `${snapshot.season.label.split(" · ")[0]}`,
			value: season,
		},
		{
			id: "mastery",
			label: "Class mastery",
			line: `${masters} of 9 classes mastered, ${ranks} of 45 ranks.`,
			value: ranks,
		},
		{
			id: "coins",
			label: "Achievement coins",
			line: `of ${ACHIEVEMENT_COIN_COUNT} struck.`,
			value: coins,
		},
	];
	return (
		<section aria-label="Your levels" className="lvl">
			<CollectorLevelCard
				collected={book.collected}
				compact
				level={book.level}
				total={book.total}
			/>
			{levels.map((entry) => (
				<div className="lvl-cell" data-level={entry.id} key={entry.id}>
					<span>{entry.label}</span>
					<b>{formatNumber(entry.value)}</b>
					<small>{entry.line}</small>
				</div>
			))}
		</section>
	);
}
