import {
	COSMETIC_SLOTS,
	type CosmeticSlot,
	LEVEL_CLASSES,
} from "@renown/game-data";

import { OptionType } from "./discord-api";

// The bot's slash commands, as register-commands.ts sends them to Discord
// and as the handlers read them. Names and choices here are the contract:
// change one and run the registration again.

/** The boards /leaderboard knows. The API answers which are open today. */
export const BOARDS = [
	{ id: "career", label: "Career level" },
	{ id: "season", label: "Season level" },
	{ id: "wave", label: "Deepest Expedition" },
	{ id: "mission", label: "Mission clear times" },
	{ id: "map", label: "Map" },
	{ id: "clear", label: "Timed clears" },
	{ id: "class", label: "Class level" },
	{ id: "classes", label: "All classes" },
	{ id: "weapon", label: "Weapon level" },
	{ id: "quartermaster", label: "Quartermaster" },
] as const;
export type BoardId = (typeof BOARDS)[number]["id"];

export function isBoardId(value: unknown): value is BoardId {
	return BOARDS.some((board) => board.id === value);
}

export const SLOT_LABELS: Readonly<Record<CosmeticSlot, string>> = {
	avatar: "Picture",
	backdrop: "Backdrop",
	banner: "Banner",
	frame: "Frame",
	hat: "Hat",
	loading: "Loading screen",
	lobby: "Lobby background",
	nameplate: "Nameplate",
	noisemaker: "Noisemaker",
	paint: "Name paint",
	pose: "Pose",
	profileEffect: "Profile effect",
	sheen: "Killstreak sheen",
	title: "Title",
	unusual: "Unusual effect",
};

const PLAYER_OPTION = {
	description:
		"Steam profile link, SteamID64, vanity name, or a linked @mention. Empty: you.",
	max_length: 200,
	name: "player",
	required: false,
	type: OptionType.String,
} as const;

const CLASS_CHOICES = LEVEL_CLASSES.map((entry) => ({
	name: entry.label,
	value: entry.id,
}));

export interface CommandOption {
	autocomplete?: boolean;
	choices?: { name: string; value: string }[];
	description: string;
	max_length?: number;
	min_length?: number;
	name: string;
	required?: boolean;
	type: number;
}

export interface CommandDefinition {
	/** Where the command shows: servers (0), DMs with the bot (1), and
	 *  group DMs and other DMs (2, for a user who installed the app). */
	contexts: number[];
	description: string;
	/** Who installs it: a server (0) or a user, for their own DMs (1). */
	integration_types: number[];
	name: string;
	options: CommandOption[];
	type: 1;
}

/** Server channels, DMs with the bot, and any DM for a user install. */
export const COMMAND_CONTEXTS = [0, 1, 2] as const;
/** Installed to a server, or to a user's own account. */
export const INSTALL_TYPES = [0, 1] as const;

function command(
	name: string,
	description: string,
	options: CommandOption[] = []
): CommandDefinition {
	return {
		contexts: [...COMMAND_CONTEXTS],
		description,
		integration_types: [...INSTALL_TYPES],
		name,
		options,
		type: 1,
	};
}

export const COMMANDS: readonly CommandDefinition[] = [
	command(
		"rank",
		"A merc's career and season level, prestige, and board places.",
		[PLAYER_OPTION]
	),
	command("leaderboard", "The top 10 of a Renown board.", [
		{
			choices: BOARDS.map((board) => ({ name: board.label, value: board.id })),
			description: "Which board (default: season).",
			name: "board",
			type: OptionType.String,
		},
		{
			description: "Two-letter country code, such as SG or DE.",
			max_length: 2,
			min_length: 2,
			name: "country",
			type: OptionType.String,
		},
		{
			choices: CLASS_CHOICES,
			description: "Class boards and Quartermaster: the class.",
			name: "class",
			type: OptionType.String,
		},
		{
			description: "Weapon board: the weapon id, such as rocket-launcher.",
			max_length: 64,
			name: "weapon",
			type: OptionType.String,
		},
		{
			description: "Timed clears: the mission id, such as mvm_decoy_advanced.",
			max_length: 96,
			name: "mission",
			type: OptionType.String,
		},
		{
			description: "Mission and map boards: the map, such as mvm_decoy.",
			max_length: 64,
			name: "map",
			type: OptionType.String,
		},
	]),
	command("profile", "A merc's profile card: titles, showcase, main stats.", [
		PLAYER_OPTION,
	]),
	command("stats", "A merc's main MvM stats, or one class's.", [
		PLAYER_OPTION,
		{
			choices: CLASS_CHOICES,
			description: "Only this class.",
			name: "class",
			type: OptionType.String,
		},
	]),
	command("live", "Renown servers with mercs on them right now."),
	command(
		"playlist",
		"What is on now in Missions, Expeditions, Blitz and Elite Ops."
	),
	command("locker", "A merc's earned items and what they wear.", [
		PLAYER_OPTION,
	]),
	command("equip", "Wear an item from your Locker.", [
		{
			autocomplete: true,
			description: "The item, by name.",
			max_length: 100,
			name: "item",
			required: true,
			type: OptionType.String,
		},
	]),
	command("unequip", "Empty one slot of your look.", [
		{
			choices: COSMETIC_SLOTS.map((slot) => ({
				name: SLOT_LABELS[slot],
				value: slot,
			})),
			description: "The slot to empty.",
			name: "slot",
			required: true,
			type: OptionType.String,
		},
	]),
	command(
		"bars",
		"Your Australium bars for the Mann Co. Store. Only you see the answer."
	),
	command("link", "Link your Discord account to your Steam account on Renown."),
	command("unlink", "Remove the link between your Discord and Steam accounts."),
	command(
		"report",
		"Report a problem to Renown staff. Only you see the answer; staff reply by DM.",
		[
			{
				description: "A screenshot (PNG, JPG, WebP, GIF) or a log (.txt, .log).",
				name: "file",
				required: false,
				type: OptionType.Attachment,
			},
			{
				description: "Another screenshot or log.",
				name: "file2",
				required: false,
				type: OptionType.Attachment,
			},
		]
	),
];

/**
 * Who sees each command's answer. Private: only the caller (Discord's
 * ephemeral flag), for anything about their own account: the Steam link, bars,
 * items and what they wear. Public: posted in the channel, for what renown.tf
 * shows anyone: ranks, boards, records and servers. The dispatcher
 * (handlers.ts) enforces this table, and a command missing from it is private.
 * Refusals and errors are private on every command.
 */
export type CommandVisibility = "private" | "public";

export const COMMAND_VISIBILITY: Readonly<Record<string, CommandVisibility>> = {
	bars: "private",
	equip: "private",
	leaderboard: "public",
	link: "private",
	live: "public",
	locker: "private",
	playlist: "public",
	profile: "public",
	rank: "public",
	report: "private",
	stats: "public",
	unequip: "private",
	unlink: "private",
};

/** True only for a command listed as public. */
export function isPublicCommand(name: string): boolean {
	return (
		Object.hasOwn(COMMAND_VISIBILITY, name) &&
		COMMAND_VISIBILITY[name] === "public"
	);
}
