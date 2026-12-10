"use client";

// A map's name as the way in to its profile. Used wherever a row or a line
// names a map and is not itself a link: a run report, a Gauntlet run, the
// latest runs on Stats. A map the game data does not know stays plain text,
// because it has no profile to open, and so does a map with no run yet (its
// profile answers 404 then, board-gate.tsx).

import { findMapById } from "@renown/game-data";

import { useWayIn } from "../board-gate";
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
	const href = recordsHref({ kind: "map", mapId });
	const open = useWayIn(map ? href : null);
	if (!map) {
		return <>{fallback ?? mapId}</>;
	}
	if (!open) {
		return <>{map.label}</>;
	}
	return (
		<RecordsLink className="rc-maplink" href={href}>
			{map.label}
		</RecordsLink>
	);
}
