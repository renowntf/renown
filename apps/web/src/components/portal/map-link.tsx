"use client";

// A map's name as the way in to its profile. Used wherever a row or a line
// names a map and is not itself a link: a run report, a Gauntlet run, the
// latest runs on Stats. A map the game data does not know stays plain text,
// because it has no profile to open.

import { findMapById } from "@renown/game-data";

import { recordsHref } from "../timer-view";
import { RecordsLink } from "./records-parts";

export function MapLink({
	fallback,
	mapId,
}: {
	/** Shown, as plain text, for a map with no profile. */
	fallback?: string;
	mapId: string;
}) {
	const map = findMapById(mapId);
	if (!map) {
		return <>{fallback ?? mapId}</>;
	}
	return (
		<RecordsLink
			className="rc-maplink"
			href={recordsHref({ kind: "map", mapId })}
		>
			{map.label}
		</RecordsLink>
	);
}
