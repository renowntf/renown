"use client";

// The wall of maps: every map with a mission on Renown, as a small print of
// the place with its name lettered the way its own profile letters it. Each
// print is the way in to that map's profile. The maps and their missions
// are game data, so the wall stands from day one, runs or not (game-data
// board-kinds.ts CATALOG_PAGES). The count of world records on a print
// comes from the records index, and shows only on a map that has one.
// Shown under Records > Maps and at /records/map.

import type { TimerMissionSummary } from "@renown/game-data";
import Image from "next/image";
import type { CSSProperties } from "react";
import { mapFont } from "../map-fonts";
import { mapTheme } from "../map-themes";
import { DIFFICULTY_LABELS, mapHeroImage } from "../playlist-data";
import { recordsHref } from "../timer-view";
import {
	blockedMapGroups,
	type WallMap,
	wallShelves,
} from "./records-map-data";
import { RecordsLink } from "./records-parts";
import { formatNumber, Rule } from "./shared";

const SPACES = /\s+/;

function plural(count: number, word: string): string {
	return `${formatNumber(count)} ${word}${count === 1 ? "" : "s"}`;
}

/** One print on the wall. */
function MapPrint({
	lettered,
	map,
	records,
}: {
	lettered: boolean;
	map: WallMap;
	records: number;
}) {
	const theme = mapTheme(map.id);
	const font = mapFont(map.id);
	// The name as the map's own art spells it; the longest word sets its size.
	const title = theme.title ?? map.label;
	const longest = Math.max(...title.split(SPACES).map((word) => word.length));
	const style = {
		"--map-accent": theme.accent,
		"--map-chars": Math.max(longest, 6),
		"--map-deep": theme.deep,
		"--map-font": lettered ? font.family : undefined,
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

/** The normal maps not in the pool yet, each under its reason, so none is
 * left off the wall without a word. */
function BlockedMaps() {
	const groups = blockedMapGroups();
	const count = groups.reduce((sum, group) => sum + group.maps.length, 0);
	if (count === 0) {
		return null;
	}
	return (
		<section
			aria-label="Not in the pool yet"
			className="mw-shelf"
			id="not-in-pool"
		>
			<Rule
				note={`${plural(count, "map")} · Attack on Teufort cannot run them yet`}
			>
				Not in the pool yet
			</Rule>
			<dl className="mw-blocked">
				{groups.map((group) => (
					<div key={group.reason}>
						<dt>{group.reason}</dt>
						<dd>
							{group.maps.map((map) => (
								<span key={map.id} title={map.id}>
									{map.label}
								</span>
							))}
						</dd>
					</div>
				))}
			</dl>
		</section>
	);
}

export function MapsWall({
	lettered = true,
	summaries,
}: {
	/** False while the wall only stands in for a screen still being asked for:
	 *  the names wait in the site's own type, and no typeface is fetched. */
	lettered?: boolean;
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
								<MapPrint
									lettered={lettered}
									map={map}
									records={recordsOn.get(map.id) ?? 0}
								/>
							</li>
						))}
					</ul>
				</section>
			))}
			<BlockedMaps />
		</div>
	);
}
