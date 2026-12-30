import { PLAY_PATH, type PlaylistState } from "@renown/game-data";

import { type CardRequest, cardUrl } from "./card-request";
import { BOARDS, type BoardId } from "./commands";
import type {
	BoardQuery,
	BoardRow,
	ClassLine,
	LiveServer,
	MercProfile,
	MercRank,
	MercStats,
} from "./data";
import { EMBED_LIMITS, type Embed, type EmbedField } from "./discord-api";
import {
	COLORS,
	classLabel,
	clip,
	clipField,
	countdown,
	flag,
	formatHours,
	formatNumber,
	formatValue,
	placeMark,
	plain,
	playerPage,
	prettyId,
	siteBase,
	siteLink,
} from "./style";

// The bot's answers as Discord embeds, built from plain data only, so the
// tests read them without Discord. Every merc name is made plain first: a
// name can never format the message or mention anyone.

const FOOTER = "Renown";

function footer(): Embed["footer"] {
	return { text: FOOTER };
}

/** A one-line answer: a refusal, an empty state, a notice. */
export function noticeEmbed(text: string, color: number = COLORS.tan): Embed {
	return {
		color,
		description: clip(text, EMBED_LIMITS.description),
		footer: footer(),
	};
}

function nameWithFlag(
	name: string,
	country: string | null | undefined
): string {
	const mark = flag(country);
	return mark ? `${mark} ${plain(name)}` : plain(name);
}

// /rank, /leaderboard, /profile, /stats ----------------------------------------
// Each answers with a picture (cards.ts, drawn by the site) and one short line
// of text, so the answer still reads where pictures are off.

function card(
	siteUrl: string,
	request: CardRequest,
	worn?: readonly string[]
): Pick<Embed, "image"> {
	return { image: { url: cardUrl(siteUrl, request, { worn }) } };
}

export function rankEmbed(rank: MercRank, siteUrl: string): Embed {
	const season =
		rank.seasonNumber === null ? "Season" : `Season ${rank.seasonNumber}`;
	return {
		color: COLORS.gold,
		description: `Career level **${formatNumber(rank.careerLevel)}** | ${season} level **${formatNumber(rank.seasonLevel)}**`,
		footer: footer(),
		...card(siteUrl, { kind: "rank", steamId: rank.steamId }),
		title: clip(
			nameWithFlag(rank.displayName, rank.country),
			EMBED_LIMITS.title
		),
		url: playerPage(siteUrl, rank.steamId),
	};
}

export function boardLabel(board: BoardId): string {
	return BOARDS.find((entry) => entry.id === board)?.label ?? board;
}

/** The board's heading: "Class level: Soldier", "Mission clear times: Decoy". */
export function boardTitle(query: BoardQuery): string {
	const target = query.classId
		? classLabel(query.classId)
		: query.weaponId
			? prettyId(query.weaponId)
			: query.missionId
				? prettyId(query.missionId)
				: query.mapId
					? prettyId(query.mapId)
					: "";
	return target
		? `${boardLabel(query.board)}: ${target}`
		: boardLabel(query.board);
}

/** Why a board with no rows is not shown: the bot never offers one. */
export function emptyBoardLine(query: BoardQuery): string {
	return query.country
		? `No mercs from ${query.country.toUpperCase()} on this board yet. Leave out the country for the worldwide board.`
		: "Nobody is on this board yet.";
}

/** A board with at least one row (the handler refuses an empty one). */
export function boardEmbed(
	query: BoardQuery,
	title: string,
	rows: readonly BoardRow[],
	siteUrl: string
): Embed {
	const where = query.country
		? ` ${flag(query.country)} ${query.country.toUpperCase()}`
		: "";
	const [leader] = rows;
	return {
		color: COLORS.red,
		...(leader
			? {
					description: clip(
						`${placeMark(leader.place)} ${nameWithFlag(leader.displayName, leader.country)} **${formatValue(leader.value, leader.unit)}**`,
						EMBED_LIMITS.description
					),
				}
			: {}),
		footer: footer(),
		...card(siteUrl, { kind: "board", query }),
		title: clip(`${title}${where}`, EMBED_LIMITS.title),
		url: siteLink(siteUrl, "/records"),
	};
}

export function profileEmbed(profile: MercProfile, siteUrl: string): Embed {
	const worn = profile.equippedTitle
		? `*${plain(profile.equippedTitle)}* | `
		: "";
	return {
		color: COLORS.blue,
		description: `${worn}Career level **${formatNumber(profile.careerLevel)}**`,
		footer: footer(),
		...card(siteUrl, { kind: "profile", steamId: profile.steamId }, [
			profile.equippedTitle ?? "",
		]),
		title: clip(
			nameWithFlag(profile.displayName, profile.country),
			EMBED_LIMITS.title
		),
		url: playerPage(siteUrl, profile.steamId),
	};
}

export function statsEmbed(merc: MercStats, siteUrl: string): Embed {
	const title = clip(
		`${plain(merc.displayName)}: MvM stats`,
		EMBED_LIMITS.title
	);
	if (!merc.stats) {
		return {
			color: COLORS.red,
			description: "No games on a Renown server yet.",
			footer: footer(),
			title,
			url: playerPage(siteUrl, merc.steamId),
		};
	}
	return {
		color: COLORS.red,
		description: `**${formatNumber(merc.stats.robotsKilled ?? 0)}** robots destroyed | best wave **${formatNumber(merc.stats.bestWave ?? 0)}**`,
		footer: footer(),
		...card(siteUrl, { kind: "stats", steamId: merc.steamId }),
		title,
		url: playerPage(siteUrl, merc.steamId),
	};
}

export function classStatsEmbed(line: ClassLine, siteUrl: string): Embed {
	return {
		color: COLORS.red,
		description: `Level **${formatNumber(line.level)}**${line.maxed ? " (max)" : ""} | ${formatHours(line.seconds)} played`,
		footer: footer(),
		...card(siteUrl, {
			classId: line.classId,
			kind: "class",
			steamId: line.steamId,
		}),
		title: clip(
			`${plain(line.displayName)}: ${classLabel(line.classId)}`,
			EMBED_LIMITS.title
		),
		url: playerPage(siteUrl, line.steamId),
	};
}

// /live --------------------------------------------------------------------

const MODE_LABELS: Readonly<Record<string, string>> = {
	aot: "Attack on Titan",
	expedition: "Expedition",
	rift: "Mission",
};

export function liveEmbed(
	servers: readonly LiveServer[],
	siteUrl: string
): Embed {
	const busy = servers
		.filter((server) => server.players > 0)
		.sort((a, b) => b.players - a.players)
		.slice(0, EMBED_LIMITS.fields);
	if (busy.length === 0) {
		return {
			...noticeEmbed(
				"No mercs on a Renown server right now. Start one from the Play page."
			),
			title: "Live servers",
			url: siteLink(siteUrl, PLAY_PATH),
		};
	}
	return {
		color: COLORS.blue,
		fields: busy.map((server) => {
			const lines = [
				`${MODE_LABELS[server.mode] ?? server.mode} on ${prettyId(server.mapId)}`,
				plain(server.mission),
				`${server.players}/${server.maxPlayers} mercs${server.wave ? `, wave ${server.wave}` : ""}`,
				server.connectAddress
					? `Join: \`connect ${server.connectAddress}\``
					: "Join from the Play page",
			];
			return {
				inline: false,
				name: clip(plain(server.label), EMBED_LIMITS.fieldName),
				value: clipField(lines.join("\n")),
			};
		}),
		footer: footer(),
		title: `Live servers (${busy.length})`,
		url: siteLink(siteUrl, PLAY_PATH),
	};
}

// /playlist ----------------------------------------------------------------

const ACCENTS: Readonly<Record<string, number>> = {
	blue: COLORS.blue,
	gold: COLORS.gold,
	green: COLORS.green,
	red: COLORS.red,
};

export function playlistEmbeds(
	states: readonly PlaylistState[],
	siteUrl: string
): Embed[] {
	if (states.length === 0) {
		return [noticeEmbed("No playlist is on right now.")];
	}
	return states.slice(0, 4).map((state) => {
		const entries = state.current.entries.slice(0, 6);
		const more = state.current.entries.length - entries.length;
		const lines = entries.map(
			(entry) =>
				`- **${plain(entry.title)}** (${plain(entry.mapLabel)})${entry.difficulty ? `, ${plain(entry.difficulty)}` : ""}`
		);
		if (more > 0) {
			lines.push(`and ${more} more`);
		}
		const fields: EmbedField[] = [
			{ inline: true, name: "Changes", value: countdown(state.current.endsAt) },
			{
				inline: true,
				name: "XP",
				value:
					state.playlist.xpMultiplier === 1
						? "1x"
						: `${state.playlist.xpMultiplier}x`,
			},
		];
		if (state.current.modifiers.length > 0) {
			fields.push({
				inline: false,
				name: "Modifiers",
				value: clipField(state.current.modifiers.map(prettyId).join(", ")),
			});
		}
		return {
			color: ACCENTS[state.playlist.accent] ?? COLORS.gold,
			description: clip(
				lines.length > 0
					? lines.join("\n")
					: "Nothing scheduled in this window.",
				EMBED_LIMITS.description
			),
			fields,
			footer: footer(),
			title: `${state.playlist.label}: ${state.playlist.tagline}`,
			url: `${siteBase(siteUrl)}/play/${state.playlist.id}`,
		};
	});
}
