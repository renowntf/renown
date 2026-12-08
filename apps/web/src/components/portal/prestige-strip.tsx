"use client";

// Career prestige and season stars, on the merc's record. Each Casual tier
// past the first is a prestige, shown in that tier's badge shell; season XP
// past level 100 makes stars. Hidden while the API has no levels answer.

import {
	automatedSeasonId,
	type LevelsAnswer,
	type SeasonConfig,
	seasonKeyLabel,
} from "@renown/game-data";
import Image from "next/image";

import { prestigeShell, starRow } from "../levels-view";
import { useLevels, usePlayerLevels } from "../use-levels";
import { formatNumber, Glyph, localBadgeAsset, Meter } from "./shared";

import "../../styles/class-levels.css";

export function PrestigeStrip({
	answer,
	running,
}: {
	answer: LevelsAnswer;
	/** The running season, from the season config, to name the stars' season. */
	running: Pick<SeasonConfig, "id" | "label">;
}) {
	const { prestige, season } = answer;
	const seasonName =
		season.seasonNumber === null
			? null
			: seasonKeyLabel(automatedSeasonId(season.seasonNumber), running);
	const shell = prestigeShell(prestige.tier);
	const { drawn, more } = starRow(season.stars);
	return (
		<div className="ml-prestige">
			<div className="ml-prestige__career">
				<span className="ml-prestige__shell" data-tier={prestige.tier}>
					{shell ? (
						<Image
							alt={`Casual tier ${prestige.tier} badge`}
							height={72}
							src={localBadgeAsset(shell.imageUrl)}
							unoptimized
							width={72}
						/>
					) : (
						<span aria-hidden="true" className="ml-prestige__plain">
							{prestige.rank}
						</span>
					)}
				</span>
				<span className="ml-prestige__text">
					<small>Career</small>
					<b>{prestige.title || "No prestige yet"}</b>
					<span>
						Rank {formatNumber(prestige.rank)} ·{" "}
						{formatNumber(prestige.careerXp)} XP
					</span>
				</span>
			</div>
			<div className="ml-prestige__season">
				<small>
					{seasonName === null ? "Season stars" : `Stars in ${seasonName}`}
					{season.title ? <em>{season.title}</em> : null}
				</small>
				<span
					aria-label={`${season.stars} season ${season.stars === 1 ? "star" : "stars"}`}
					className="ml-stars"
					role="img"
				>
					{drawn > 0 ? (
						Array.from({ length: drawn }, (_, index) => (
							// biome-ignore lint/suspicious/noArrayIndexKey: a row of stars
							<span key={index}>
								<Glyph name="star" />
							</span>
						))
					) : (
						<span className="ml-stars__none">
							<Glyph name="star" />
						</span>
					)}
					{more > 0 ? <b>+{more}</b> : null}
					<i>
						{season.stars} {season.stars === 1 ? "star" : "stars"}
					</i>
				</span>
				<Meter gold max={season.xpPerStar} thin value={season.xpIntoStar} />
				<span className="ml-prestige__next">
					{season.overtimeXp > 0
						? `${formatNumber(season.xpIntoStar)} / ${formatNumber(season.xpPerStar)} XP to star ${season.stars + 1}`
						: `Past season level 100, every ${formatNumber(season.xpPerStar)} XP is a star`}
				</span>
			</div>
		</div>
	);
}

/** The signed-in merc's prestige and stars. */
export function MyPrestige({
	authenticated,
	season,
}: {
	authenticated: boolean;
	season: Pick<SeasonConfig, "id" | "label">;
}) {
	const answer = useLevels(authenticated);
	return answer ? <PrestigeStrip answer={answer} running={season} /> : null;
}

/** Another merc's prestige and stars, on their public page. */
export function PlayerPrestige({
	season,
	steamId,
}: {
	season: Pick<SeasonConfig, "id" | "label">;
	steamId: string;
}) {
	const answer = usePlayerLevels(steamId);
	return answer ? <PrestigeStrip answer={answer} running={season} /> : null;
}
