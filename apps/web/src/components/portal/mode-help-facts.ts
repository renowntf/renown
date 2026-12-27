// The words of the "?" card beside a playlist's name (mode-help.tsx), kept
// apart from its markup so tests read them without the browser parts.

import type { PlaylistDefinition, PlaylistId } from "@renown/game-data";
import {
	AOT_POOL_MAPS,
	isSmissmasMap,
	MVM_MISSIONS,
	STOCK_TEAM_SIZE,
} from "@renown/game-data";

import { docsUrl } from "@/lib/site";
import type { FactGlyphName } from "../fact-glyph";
import { formatMultiplier, partySize } from "../playlist-data";

/** The section of the Game modes docs page for each playlist. */
const DOCS_SECTION: Readonly<Record<PlaylistId, string>> = {
	blitz: "playlists",
	civilian: "civilian-and-defend-the-fort",
	elite: "playlists",
	escort: "raid-and-escort",
	expeditions: "expeditions",
	fort: "civilian-and-defend-the-fort",
	gauntlet: "gauntlet",
	invasion: "invasion",
	missions: "missions",
	raid: "raid-and-escort",
};

export function modeDocsUrl(id: PlaylistId): string {
	return docsUrl(`/docs/game-modes#${DOCS_SECTION[id]}`);
}

export interface ModeHelpFact {
	glyph: FactGlyphName;
	label: string;
	value: string;
}

/** The playlists that pick from the Expedition map pool (game-data
 * expeditions.ts): every stock MvM map and the normal maps AOT runs. */
const POOL_PLAYLISTS: ReadonlySet<PlaylistId> = new Set([
	"expeditions",
	"gauntlet",
]);

/** How many maps the Expedition pool holds all year, as the card says it: the
 * Smissmas maps come and go (game-data smissmas-maps.ts), so they are not in
 * the number. */
export function poolMapsFact(): string {
	const stock = new Set(MVM_MISSIONS.map((mission) => mission.mapId)).size;
	const normal = AOT_POOL_MAPS.filter(
		(map) => !isSmissmasMap(map.mapId)
	).length;
	return `${stock} MvM maps and ${normal} normal map${normal === 1 ? "" : "s"} (AOT)`;
}

/** The short facts strip: team, length, rotation, the maps it picks from
 * when that is the Expedition pool, and the XP it pays. */
export function modeHelpFacts(
	playlist: PlaylistDefinition,
	modifiers: readonly string[]
): ModeHelpFact[] {
	const today = partySize(playlist, modifiers);
	const bigSquad =
		playlist.maxPlayers > STOCK_TEAM_SIZE && !modifiers.includes("big_squad");
	return [
		{
			glyph: "team",
			label: "Team",
			value: bigSquad ? `${today}, ${playlist.maxPlayers} on Big Squad` : today,
		},
		{ glyph: "length", label: "Length", value: playlist.durationLabel },
		{ glyph: "rotation", label: "Rotation", value: playlist.cadenceLabel },
		...(POOL_PLAYLISTS.has(playlist.id)
			? [{ glyph: "rotation" as const, label: "Maps", value: poolMapsFact() }]
			: []),
		{
			glyph: "pays",
			label: "Pays",
			value: `${formatMultiplier(playlist.xpMultiplier)} XP`,
		},
	];
}
