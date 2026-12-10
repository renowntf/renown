// The parts of Discord's interactions API the Renown bot uses: what Discord
// posts to the interactions endpoint and what the endpoint answers. See
// https://discord.com/developers/docs/interactions/receiving-and-responding.
// Plain types and numbers only, so the handlers and tests need no Discord
// library.

export const InteractionType = {
	Ping: 1,
	ApplicationCommand: 2,
	MessageComponent: 3,
	Autocomplete: 4,
} as const;

export const ResponseType = {
	Pong: 1,
	ChannelMessage: 4,
	AutocompleteResult: 8,
} as const;

export const OptionType = {
	String: 3,
	Integer: 4,
	Boolean: 5,
	User: 6,
} as const;

/** Message flag: only the caller sees the answer. */
export const EPHEMERAL = 64;

/** Discord's own limits on one embed. */
export const EMBED_LIMITS = {
	description: 4096,
	fieldName: 256,
	fieldValue: 1024,
	fields: 25,
	footer: 2048,
	title: 256,
	/** All text of all embeds of one message together. */
	total: 6000,
} as const;

/** Most choices one autocomplete answer may carry. */
export const AUTOCOMPLETE_MAX = 25;

export interface DiscordUser {
	id: string;
	username?: string;
	global_name?: string | null;
}

export interface InteractionOption {
	name: string;
	type: number;
	value?: string | number | boolean;
	/** Autocomplete: the option the caller is typing in. */
	focused?: boolean;
	options?: InteractionOption[];
}

export interface Interaction {
	id: string;
	type: number;
	application_id?: string;
	token?: string;
	guild_id?: string;
	channel_id?: string;
	/** Set in a server. */
	member?: { user?: DiscordUser };
	/** Set in a DM. */
	user?: DiscordUser;
	data?: {
		name: string;
		options?: InteractionOption[];
		resolved?: { users?: Record<string, DiscordUser> };
	};
}

export interface EmbedField {
	name: string;
	value: string;
	inline?: boolean;
}

export interface Embed {
	title?: string;
	description?: string;
	url?: string;
	color?: number;
	fields?: EmbedField[];
	thumbnail?: { url: string };
	image?: { url: string };
	footer?: { text: string; icon_url?: string };
	author?: { name: string; url?: string; icon_url?: string };
	timestamp?: string;
}

/** Component type of a row of buttons, and of one button in it. */
export const ComponentType = {
	ActionRow: 1,
	Button: 2,
} as const;

/** Button style that opens a web address instead of posting back. */
export const LINK_BUTTON = 5;

/** A button that opens a page on the caller's own browser. */
export interface LinkButton {
	type: typeof ComponentType.Button;
	style: typeof LINK_BUTTON;
	label: string;
	url: string;
}

export interface ActionRow {
	type: typeof ComponentType.ActionRow;
	components: LinkButton[];
}

export interface MessageData {
	content?: string;
	embeds?: Embed[];
	components?: ActionRow[];
	flags?: number;
	/** Always empty: an answer never pings anyone. */
	allowed_mentions: { parse: never[] };
}

export type InteractionResponse =
	| { type: typeof ResponseType.Pong }
	| { type: typeof ResponseType.ChannelMessage; data: MessageData }
	| {
			type: typeof ResponseType.AutocompleteResult;
			data: { choices: { name: string; value: string }[] };
	  };

/** The Discord user who ran the command. */
export function callerOf(interaction: Interaction): DiscordUser | null {
	return interaction.member?.user ?? interaction.user ?? null;
}

/** The options of a command as name to value. */
export function optionsOf(
	interaction: Interaction
): Record<string, string | number | boolean> {
	const out: Record<string, string | number | boolean> = {};
	for (const option of interaction.data?.options ?? []) {
		if (option.value !== undefined) {
			out[option.name] = option.value;
		}
	}
	return out;
}

/** The option the caller is typing in, for autocomplete. */
export function focusedOption(
	interaction: Interaction
): { name: string; value: string } | null {
	const option = interaction.data?.options?.find((entry) => entry.focused);
	return option
		? { name: option.name, value: String(option.value ?? "") }
		: null;
}
