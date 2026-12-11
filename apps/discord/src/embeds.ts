import { PLAY_PATH, type PlaylistState, type StatKey } from "@renown/game-data";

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
	classIcon,
	classLabel,
	clip,
	clipField,
	countdown,
	flag,
	formatHours,
	formatNumber,
	formatValue,
	ordinal,
	placeMark,
	plain,
	playerPage,
	prettyId,
	siteBase,
	siteLink,
	tierBadge,
} from "./style";

// The bot's answers as Discord embeds, built from plain data only, so the
// tests read them without Discord. Every merc name is made plain first: a
// name can never format the message or mention anyone.

const FOOTER = "Renown | Mann vs. Machine";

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

// /rank --------------------------------------------------------------------

export function rankEmbed(rank: MercRank, siteUrl: string): Embed {
	const prestige =
		rank.prestige.prestige > 0
			? `Prestige ${rank.prestige.prestige}, ${rank.prestige.title}`
			: rank.prestige.title || "No prestige yet";
	const season =
		rank.seasonNumber === null ? "Season" : `Season ${rank.seasonNumber}`;
	const stars =
		rank.stars > 0
			? `${"★".repeat(Math.min(rank.stars, 10))}${rank.stars > 10 ? ` x${rank.stars}` : ""}`
			: "No stars yet";
	const fields: EmbedField[] = [
		{
			inline: true,
			name: "Career",
			value: `Level **${formatNumber(rank.careerLevel)}**\nRank ${formatNumber(rank.prestige.rank)}, tier ${rank.prestige.tier}\n${plain(prestige)}`,
		},
		{
			inline: true,
			name: season,
			value: `Level **${formatNumber(rank.seasonLevel)}**\n${stars}${rank.starTitle ? `\n${plain(rank.starTitle)}` : ""}`,
		},
		{
			inline: false,
			name: "Board places",
			value: [
				`Career: ${rank.careerPlace ? ordinal(rank.careerPlace) : "not ranked"}`,
				`${season}: ${rank.seasonPlace ? ordinal(rank.seasonPlace) : "not ranked"}`,
			].join("\n"),
		},
	];
	const badge = tierBadge(siteUrl, rank.prestige.tier);
	return {
		color: COLORS.gold,
		fields,
		footer: footer(),
		...(badge ? { thumbnail: { url: badge } } : {}),
		title: clip(
			nameWithFlag(rank.displayName, rank.country),
			EMBED_LIMITS.title
		),
		url: playerPage(siteUrl, rank.steamId),
	};
}

// /leaderboard -------------------------------------------------------------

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

function boardLine(row: BoardRow): string {
	const note = row.note ? ` (${plain(row.note)})` : "";
	return `${placeMark(row.place)} ${nameWithFlag(row.displayName, row.country)} **${formatValue(row.value, row.unit)}**${note}`;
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
	const top = rows.slice(0, 10);
	const leader = top[0];
	return {
		color: COLORS.red,
		description: clip(top.map(boardLine).join("\n"), EMBED_LIMITS.description),
		footer: footer(),
		...(leader?.classId
			? { thumbnail: { url: classIcon(siteUrl, leader.classId) } }
			: {}),
		...(query.classId && !leader?.classId
			? { thumbnail: { url: classIcon(siteUrl, query.classId) } }
			: {}),
		title: clip(`${title}${where}`, EMBED_LIMITS.title),
		url: siteLink(siteUrl, "/records"),
	};
}

// /profile and /stats ------------------------------------------------------

/** The stats every MvM merc cares about, in the order shown. */
export const MAIN_STATS: readonly { key: StatKey; label: string }[] = [
	{ key: "robotsKilled", label: "Robots destroyed" },
	{ key: "giantsKilled", label: "Giants destroyed" },
	{ key: "tanksDestroyed", label: "Tanks destroyed" },
	{ key: "damage", label: "Damage" },
	{ key: "healing", label: "Healing" },
	{ key: "creditsCollected", label: "Credits collected" },
	{ key: "wavesCleared", label: "Waves cleared" },
	{ key: "missionsCompleted", label: "Missions completed" },
	{ key: "bestWave", label: "Best wave" },
	{ key: "revives", label: "Revives" },
	{ key: "sentryBustersDestroyed", label: "Sentry Busters" },
	{ key: "bombResets", label: "Bomb resets" },
];

function statFields(
	stats: Partial<Record<StatKey, number>>,
	only?: readonly StatKey[]
): EmbedField[] {
	return MAIN_STATS.filter((stat) => !only || only.includes(stat.key)).map(
		(stat) => ({
			inline: true,
			name: stat.label,
			value: formatNumber(stats[stat.key] ?? 0),
		})
	);
}

export function profileEmbed(profile: MercProfile, siteUrl: string): Embed {
	const fields: EmbedField[] = [
		{
			inline: true,
			name: "Levels",
			value: `Career level **${formatNumber(profile.careerLevel)}**\nSeason level **${formatNumber(profile.seasonLevel)}**`,
		},
		{
			inline: true,
			name: "Prestige",
			value: plain(profile.prestige.title || "None yet"),
		},
		{
			inline: false,
			name: "Titles",
			value: clipField(
				profile.titles.length > 0
					? profile.titles.slice(0, 12).map(plain).join(", ")
					: "No titles yet"
			),
		},
		{
			inline: false,
			name: "Showcase",
			value: clipField(
				profile.showcase.length > 0
					? profile.showcase.map((line) => `- ${plain(line.label)}`).join("\n")
					: "Nothing in the showcase yet"
			),
		},
	];
	if (profile.stats) {
		fields.push(
			...statFields(profile.stats, [
				"robotsKilled",
				"damage",
				"missionsCompleted",
			])
		);
	}
	const badge = tierBadge(siteUrl, profile.prestige.tier);
	return {
		color: COLORS.blue,
		...(profile.equippedTitle
			? { description: `*${plain(profile.equippedTitle)}*` }
			: {}),
		fields,
		footer: footer(),
		...(badge ? { thumbnail: { url: badge } } : {}),
		title: clip(
			nameWithFlag(profile.displayName, profile.country),
			EMBED_LIMITS.title
		),
		url: playerPage(siteUrl, profile.steamId),
	};
}

export function statsEmbed(merc: MercStats, siteUrl: string): Embed {
	const stats = merc.stats ?? {};
	return {
		color: COLORS.red,
		...(merc.stats ? {} : { description: "No games on a Renown server yet." }),
		fields: merc.stats
			? [
					...statFields(stats),
					{
						inline: true,
						name: "Time played",
						value: formatHours(stats.timePlayedSeconds ?? 0),
					},
				]
			: [],
		footer: footer(),
		title: clip(`${plain(merc.displayName)}: MvM stats`, EMBED_LIMITS.title),
		url: playerPage(siteUrl, merc.steamId),
	};
}

const CLASS_STAT_LABELS: readonly { key: string; label: string }[] = [
	{ key: "kills", label: "Robots destroyed" },
	{ key: "giants", label: "Giants" },
	{ key: "crits", label: "Crit kills" },
	{ key: "headshots", label: "Headshots" },
	{ key: "backstabs", label: "Backstabs" },
	{ key: "busters", label: "Sentry Busters" },
	{ key: "tankDamage", label: "Tank damage" },
	{ key: "healing", label: "Healing" },
	{ key: "charges", label: "Charges" },
	{ key: "clears", label: "Clears" },
];

export function classStatsEmbed(line: ClassLine, siteUrl: string): Embed {
	const fields: EmbedField[] = [
		{
			inline: true,
			name: "Level",
			value: `**${formatNumber(line.level)}**${line.maxed ? " (max)" : ""}`,
		},
		{ inline: true, name: "Time played", value: formatHours(line.seconds) },
		...CLASS_STAT_LABELS.filter((stat) => (line.stats[stat.key] ?? 0) > 0).map(
			(stat) => ({
				inline: true,
				name: stat.label,
				value: formatNumber(line.stats[stat.key] ?? 0),
			})
		),
	];
	if (line.weapons.length > 0) {
		fields.push({
			inline: false,
			name: "Best weapons",
			value: clipField(
				line.weapons
					.slice(0, 5)
					.map(
						(weapon) =>
							`${prettyId(weapon.id)}: Lv ${weapon.level}${weapon.strange ? `, ${plain(weapon.strange)}` : ""}`
					)
					.join("\n")
			),
		});
	}
	return {
		color: COLORS.red,
		fields,
		footer: footer(),
		thumbnail: { url: classIcon(siteUrl, line.classId) },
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
