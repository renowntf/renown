import {
	type BoardsKnown,
	boardPathOpen,
	MAPS,
	MODIFIERS,
	PLAY_PATH,
	PLAYLISTS,
	playlistPage,
} from "@renown/game-data";

import { SEASON_UPDATE_TITLE } from "@/components/season-0/season-update";
import { boardsKnown } from "@/lib/records-gate";
import { loadSeasonName } from "@/lib/season-name-load";
import {
	docsUrl,
	PLAYLIST_COUNT_WORD,
	SITE_DESCRIPTION,
	SITE_NAME,
	siteUrl,
} from "@/lib/site";

// /llms.txt: what Renown is, in plain Markdown, for AI answer engines
// (the llmstxt.org format). Built once from the game data, so the playlists
// and maps here are the same ones the Play screen and the boards use.

// Rebuilt every minute: the Records part lists only the board pages that are
// open (lib/records-gate.ts), and each comes back by itself with its first row.
export const revalidate = 60;

/** A line ends with a full stop unless it already ends a sentence. */
function sentence(line: string): string {
	return /[.!?]$/.test(line) ? line : `${line}.`;
}

function link(name: string, path: string, notes: string): string {
	return `- [${name}](${siteUrl(path)}): ${notes}`;
}

function playlistLine(playlist: (typeof PLAYLISTS)[number]): string {
	const notes = [
		sentence(playlist.tagline),
		playlist.description,
		sentence(
			`${playlist.durationLabel}, ${playlist.minPlayers} to ${playlist.maxPlayers} mercs`
		),
		sentence(playlist.cadenceLabel),
		// Elite Ops already names its rate in its description: say it once.
		...(playlist.xpMultiplier > 1 &&
		!playlist.description.includes(`${playlist.xpMultiplier}x`)
			? [`Pays ${playlist.xpMultiplier}x Renown XP.`]
			: []),
	];
	return link(playlist.label, playlistPage(playlist.id), notes.join(" "));
}

/** The Records part: each board page that is open, nothing while none is. */
function recordsPart(known: BoardsKnown): string[] {
	const listed = (line: { path: string; text: string }) =>
		boardPathOpen(line.path, known) ? [line.text] : [];
	const lines = [
		{
			path: "/records",
			text: link(
				"Records",
				"/records",
				"World records, season records and personal bests for every timed Mann vs. Machine mission."
			),
		},
		{
			path: "/records/map",
			text: link(
				"Maps",
				"/records/map",
				"Every Mann vs. Machine map on Renown, each with its own profile: its missions, its robots and its fastest clears."
			),
		},
		...MAPS.map((map) => {
			const path = `/records/map/${encodeURIComponent(map.id)}`;
			return {
				path,
				text: link(
					map.label,
					path,
					`The map's profile on Renown. ${sentence(map.threat)}`
				),
			};
		}),
	].flatMap(listed);
	return lines.length > 0 ? ["## Records", "", ...lines, ""] : [];
}

function body(known: BoardsKnown, season: string): string {
	return [
		`# ${SITE_NAME}`,
		"",
		`> ${SITE_NAME} is a community game mode for Team Fortress 2. ${SITE_DESCRIPTION}`,
		"",
		"Renown is not affiliated with Valve Corporation. Team Fortress, the Team Fortress logo and all related art are trademarks of Valve Corporation.",
		"",
		"Modifiers that a playlist can roll on top of a mission:",
		"",
		...MODIFIERS.map(
			(modifier) => `- ${modifier.label}: ${modifier.description}`
		),
		"",
		"## Playlists",
		"",
		link(
			"Play",
			PLAY_PATH,
			"Pick a playlist and queue up for co-op Mann vs. Machine."
		),
		...PLAYLISTS.map(playlistLine),
		"",
		"## Get started",
		"",
		link(
			`Enlist for ${season}`,
			"/enlist",
			// No server status here: this file is static and would go stale.
			"Sign in with Steam to hold your place, earn XP and call up your squad."
		),
		link(
			SEASON_UPDATE_TITLE,
			"/season-0",
			`The update page: ${PLAYLIST_COUNT_WORD} playlists, contracts, medals and a season to climb.`
		),
		"",
		...recordsPart(known),
		"## Progression",
		"",
		link(
			"Contracts",
			"/contracts",
			"Daily, weekly and season contracts. Destroy robots, clear waves and earn XP, medals and titles."
		),
		"",
		"## Field manual",
		"",
		`- [Field manual](${docsUrl("/docs")}): how Renown works, from playlists and the queue, contracts and levels, seasons and the season pass, drops, cosmetics and Stats.`,
		`- [Field manual for AI](${docsUrl("/llms.txt")}): the manual's own llms.txt, with every page as Markdown.`,
		"",
		"## Optional",
		"",
		link("Sitemap", "/sitemap.xml", "Every public page of the site."),
		"",
	].join("\n");
}

export async function GET() {
	const [known, season] = await Promise.all([boardsKnown(), loadSeasonName()]);
	return new Response(body(known, season), {
		headers: {
			"Cache-Control": `public, max-age=${revalidate}, s-maxage=${revalidate}`,
			"Content-Type": "text/markdown; charset=utf-8",
		},
	});
}
