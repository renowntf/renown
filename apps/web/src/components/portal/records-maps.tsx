"use client";

// The wall of maps: every map with a mission, as a small print of the place
// with its name lettered the way its own profile letters it. Each print is
// the way in to that map's profile. The maps and their missions come from
// the game data, so the wall stands even while the records API is away; the
// count of world records on a print comes from the records index when there
// is one. Shown under Records > Maps and Stats > Maps.

import type { TimerMissionSummary } from "@renown/game-data";
import Image from "next/image";
import type { CSSProperties } from "react";

import { mapFont } from "../map-fonts";
import { mapTheme } from "../map-themes";
import { DIFFICULTY_LABELS, mapHeroImage } from "../playlist-data";
import { parseTimerIndex, recordsHref } from "../timer-view";
import { useTimerAnswer } from "../use-timer";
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
	const shelves = wallShelves();
	const recordsOn = new Map<string, number>();
	for (const entry of summaries) {
		if (entry.record) {
			recordsOn.set(entry.mapId, (recordsOn.get(entry.mapId) ?? 0) + 1);
		}
	}
	return (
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
	);
}

/** The wall on its own, outside the Records hub: it asks for the records
 * index itself and stands without it. */
export function MapsScreen() {
	const index = useTimerAnswer("", parseTimerIndex);
	return <MapsWall summaries={index.data?.missions ?? []} />;
}
