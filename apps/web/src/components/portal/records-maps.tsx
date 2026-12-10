"use client";

// The wall of maps: every map with a run on Renown, as a small print of the
// place with its name lettered the way its own profile letters it. Each
// print is the way in to that map's profile. The maps and their missions
// come from the game data; which have runs from the one shared read of
// GET /api/renown/stats/maps (board-entities-store.ts). A board
// (board-gate.tsx): a map with no run is left off, a shelf with none is
// left out, and with no run anywhere the wall is. The count of world
// records on a print comes from the records index when there is one. Shown
// under Records > Maps and Stats > Maps.

import { mapsWithRuns, type TimerMissionSummary } from "@renown/game-data";
import Image from "next/image";
import type { CSSProperties } from "react";
import { mapsRead } from "../board-entities-store";
import { Board } from "../board-gate";
import { mapFont } from "../map-fonts";
import { mapTheme } from "../map-themes";
import { DIFFICULTY_LABELS, mapHeroImage } from "../playlist-data";
import { useShared } from "../shared-answer";
import { recordsHref } from "../timer-view";
import { type WallMap, wallShelves } from "./records-map-data";
import { RecordsLink } from "./records-parts";
import { formatNumber, Rule } from "./shared";

const SPACES = /\s+/;

function plural(count: number, word: string): string {
	return `${formatNumber(count)} ${word}${count === 1 ? "" : "s"}`;
}

/** One print on the wall. */
function MapPrint({ map, records }: { map: WallMap; records: number }) {
	const theme = mapTheme(map.id);
	const font = mapFont(map.id);
	// The name as the map's own art spells it; the longest word sets its size.
	const title = theme.title ?? map.label;
	const longest = Math.max(...title.split(SPACES).map((word) => word.length));
	const style = {
		"--map-accent": theme.accent,
		"--map-chars": Math.max(longest, 6),
		"--map-deep": theme.deep,
		"--map-font": font.family,
		"--map-fs": font.scale,
		"--map-letter": theme.letter,
		"--map-letter-shadow": theme.letterShadow,
	} as CSSProperties;
	return (
		<RecordsLink
			className="mw-print"
			href={recordsHref({ kind: "map", mapId: map.id })}
		>
			<span className="mw-print__photo" style={style}>
				<Image
					alt=""
					fill
					sizes="(max-width: 620px) 92vw, (max-width: 1100px) 46vw, 320px"
					src={mapHeroImage(map.id)}
				/>
				<span aria-hidden="true" className="mw-print__ink" />
				<span className="mw-print__name">{title}</span>
			</span>
			<span className="mw-print__foot">
				<span className="mw-print__facts">
					<span>
						<b>{formatNumber(map.missions.length)}</b>{" "}
						{map.missions.length === 1 ? "mission" : "missions"}
					</span>
					<span>
						<b>{formatNumber(map.waves)}</b>{" "}
						{map.waves === 1 ? "wave" : "waves"}
					</span>
				</span>
				<span className="mw-print__more">
					<span data-tier={map.hardest}>
						Up to {DIFFICULTY_LABELS[map.hardest] ?? map.hardest}
					</span>
					{records > 0 ? (
						<span className="mw-print__wr">{plural(records, "record")}</span>
					) : null}
				</span>
			</span>
		</RecordsLink>
	);
}

export function MapsWall({
	summaries,
}: {
	/** The records index, for the count of records on each print. */
	summaries: readonly TimerMissionSummary[];
}) {
	const ran = mapsWithRuns(useShared(mapsRead).value);
	const shelves = wallShelves()
		.map((shelf) => ({
			...shelf,
			maps: shelf.maps.filter((map) => ran.has(map.id)),
		}))
		.filter((shelf) => shelf.maps.length > 0);
	const recordsOn = new Map<string, number>();
	for (const entry of summaries) {
		if (entry.record) {
			recordsOn.set(entry.mapId, (recordsOn.get(entry.mapId) ?? 0) + 1);
		}
	}
	return (
		<Board kind="runs" rows={shelves}>
			<div className="mw" data-testid="maps-wall">
				{shelves.map((shelf) => (
					<section aria-label={shelf.label} className="mw-shelf" key={shelf.id}>
						<Rule note={`${plural(shelf.maps.length, "map")} · ${shelf.note}`}>
							{shelf.label}
						</Rule>
						<ul className="mw-prints">
							{shelf.maps.map((map) => (
								<li key={map.id}>
									<MapPrint map={map} records={recordsOn.get(map.id) ?? 0} />
								</li>
							))}
						</ul>
					</section>
				))}
			</div>
		</Board>
	);
}
