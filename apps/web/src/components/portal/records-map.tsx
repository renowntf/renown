"use client";

// A map's profile: the place itself, in its own colours and its own
// lettering. On top its poster, a print of the map with the name lettered the
// way the map's own art letters it, then the brief, every mission with its
// world record and your best, the robots it sends and the bounties posted
// there. The look comes from map-themes.ts and map-fonts.ts; the numbers from
// the game data and the records API.
//
// The parts: records-map-poster.tsx, records-map-missions.tsx,
// records-map-stats.tsx, records-map-robots.tsx; the lists records-map-data.ts.

import { findMapById, WORKSHOP_MAPS, workshopCredit } from "@renown/game-data";
import type { CSSProperties } from "react";

import { mapFont } from "../map-fonts";
import { mapTheme } from "../map-themes";
import { mapHeroImage } from "../playlist-data";
import { ShareBar } from "../share-bar";
import { recordsHref, timerMissionId } from "../timer-view";
import { ratingKey, useCrowdRatings } from "../use-mission-ratings";
import { missionsOf } from "./records-map-data";
import { bountiesOf, robotsOf } from "./records-map-robot-lists";
import { MapMissions } from "./records-map-missions";
import { MapPoster, posterWords } from "./records-map-poster";
import { MapBounties, MapRobots } from "./records-map-robots";
import { RecordsMapStats } from "./records-map-stats";
import { RecordsLink, type RecordsShared } from "./records-parts";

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
	const { ranks, robots } = robotsOf(missions);
	const bounties = bountiesOf(missions);
	const records = summaries
		.filter((entry) =>
			missions.some(
				(mission) => timerMissionId(mission.popfile) === entry.missionId
			)
		)
		.filter((entry) => entry.record);
	const waves = missions.reduce((sum, mission) => sum + mission.waves, 0);
	// What mercs said after their runs here (Bad, Good, Very good).
	const mapRating = useCrowdRatings("maps")?.get(ratingKey(mapId, "maps"));

	const font = mapFont(mapId);
	const words = posterWords(
		theme,
		label,
		workshop ? workshopCredit(workshop.authors) : null
	);

	const style = {
		"--map-accent": theme.accent,
		"--map-chars": words.chars,
		"--map-deep": theme.deep,
		"--map-font": font.family,
		"--map-fs": font.scale,
		"--map-ink": theme.ink,
		"--map-letter": theme.letter,
		"--map-letter-shadow": theme.letterShadow,
		"--map-panel": theme.panel,
		...(theme.photo ? { "--map-photo": theme.photo } : {}),
		"--map-texture": theme.texture ?? "none",
	} as CSSProperties;

	return (
		<article
			className="mp"
			data-art={workshop ? "snapshot" : "print"}
			data-lettering={theme.lettering}
			data-map={mapId}
			style={style}
		>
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
				<RecordsLink
					href={recordsHref({
						kind: "hub",
						period: "all",
						track: null,
						view: "maps",
					})}
				>
					Maps
				</RecordsLink>
				<span aria-hidden="true">/</span>
				<span>{label}</span>
			</nav>

			<MapPoster
				facts={{
					missions: missions.length,
					rating: mapRating,
					records: records.length,
					robots: robots.length,
					waves,
				}}
				label={label}
				mapId={mapId}
				photo={workshop?.image ?? mapHeroImage(mapId)}
				snapshot={workshop?.image ?? null}
				words={words}
			/>
			<ShareBar
				className="mp-share"
				text={`${label} in Mann vs. Machine: ${missions.length} mission${missions.length === 1 ? "" : "s"}, its robots and the fastest clears on Renown`}
				title={`${label} map profile`}
			/>

			<div className="mp-body">
				<MapMissions
					boardsOf={boardsOf}
					missions={missions}
					threat={map?.threat}
				/>
				{/* Field report: run stats */}
				<RecordsMapStats
					mapId={mapId}
					missions={missions}
					steamId={shared.mySteamId}
				/>
				{robots.length > 0 ? <MapRobots ranks={ranks} /> : null}
				{bounties.length > 0 ? (
					<MapBounties bounties={bounties} missions={missions} />
				) : null}
			</div>
		</article>
	);
}
