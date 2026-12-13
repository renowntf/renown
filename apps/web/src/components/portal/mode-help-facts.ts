// The words of the "?" card beside a playlist's name (mode-help.tsx), kept
// apart from its markup so tests read them without the browser parts.

import type { PlaylistDefinition, PlaylistId } from "@renown/game-data";
import { STOCK_TEAM_SIZE } from "@renown/game-data";

import { docsUrl } from "@/lib/site";
import { formatMultiplier, partySize } from "../playlist-data";

/** The section of the Game modes docs page for each playlist. */
const DOCS_SECTION: Readonly<Record<PlaylistId, string>> = {
	blitz: "playlists",
	elite: "playlists",
	escort: "raid-and-escort",
	expeditions: "expeditions",
	gauntlet: "gauntlet",
	invasion: "invasion",
	missions: "missions",
	raid: "raid-and-escort",
};

export function modeDocsUrl(id: PlaylistId): string {
	return docsUrl(`/docs/game-modes#${DOCS_SECTION[id]}`);
}

export interface ModeHelpFact {
	label: string;
	value: string;
}

/** The short facts strip: team, length, rotation and the XP it pays. */
export function modeHelpFacts(
	playlist: PlaylistDefinition,
	modifiers: readonly string[]
): ModeHelpFact[] {
	const today = partySize(playlist, modifiers);
	const bigSquad =
		playlist.maxPlayers > STOCK_TEAM_SIZE && !modifiers.includes("big_squad");
	return [
		{
			label: "Team",
			value: bigSquad ? `${today}, ${playlist.maxPlayers} on Big Squad` : today,
		},
		{ label: "Length", value: playlist.durationLabel },
		{ label: "Rotation", value: playlist.cadenceLabel },
		{ label: "Pays", value: `${formatMultiplier(playlist.xpMultiplier)} XP` },
	];
}
