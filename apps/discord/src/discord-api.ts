// The parts of Discord's interactions API the Renown bot uses: what Discord
// posts to the interactions endpoint and what the endpoint answers. See
// https://discord.com/developers/docs/interactions/receiving-and-responding.
// Plain types and numbers only, so the handlers and tests need no Discord
// library.

export const InteractionType = {
	ApplicationCommand: 2,
	Autocomplete: 4,
	MessageComponent: 3,
	Ping: 1,
} as const;

export const ResponseType = {
	AutocompleteResult: 8,
	ChannelMessage: 4,
	Pong: 1,
	/** Answers a button press by changing the message the button is on. */
	UpdateMessage: 7,
} as const;

export const OptionType = {
	Boolean: 5,
	Integer: 4,
	String: 3,
	User: 6,
} as const;

/** Message flag: only the caller sees the answer. */
export const EPHEMERAL = 64;

/** Discord's own limits on one embed. */
export const EMBED_LIMITS = {
	description: 4096,
	fieldName: 256,
	fields: 25,
	fieldValue: 1024,
	footer: 2048,
	title: 256,
	/** All text of all embeds of one message together. */
	total: 6000,
} as const;

/** Most choices one autocomplete answer may carry. */
export const AUTOCOMPLETE_MAX = 25;

export interface DiscordUser {
	global_name?: string | null;
	id: string;
	username?: string;
}

export interface InteractionOption {
	/** Autocomplete: the option the caller is typing in. */
	focused?: boolean;
	name: string;
	options?: InteractionOption[];
	type: number;
	value?: string | number | boolean;
}

export interface Interaction {
	application_id?: string;
	channel_id?: string;
	data?: {
		/** A slash command's name. */
		name?: string;
		/** A pressed button's id, as the bot set it on the message. */
		custom_id?: string;
		options?: InteractionOption[];
		resolved?: { users?: Record<string, DiscordUser> };
	};
	guild_id?: string;
	id: string;
	/** Set in a server. */
	member?: { user?: DiscordUser };
	/** A button press: the message the button is on, and whose command made it. */
	message?: {
		interaction_metadata?: { user?: DiscordUser; user_id?: string };
		/** The older name of the same field. */
		interaction?: { user?: DiscordUser };
	};
	token?: string;
	type: number;
	/** Set in a DM. */
	user?: DiscordUser;
}

export interface EmbedField {
	inline?: boolean;
	name: string;
	value: string;
}

export interface Embed {
	author?: { name: string; url?: string; icon_url?: string };
	color?: number;
	description?: string;
	fields?: EmbedField[];
	footer?: { text: string; icon_url?: string };
	image?: { url: string };
	thumbnail?: { url: string };
	timestamp?: string;
	title?: string;
	url?: string;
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
	label: string;
	style: typeof LINK_BUTTON;
	type: typeof ComponentType.Button;
	url: string;
}

/** Button styles that post back to the bot with their `custom_id`. */
export const ButtonStyle = {
	Danger: 4,
	Primary: 1,
	Secondary: 2,
	Success: 3,
} as const;

/** A button that posts back to the bot as the Discord user who pressed it. */
export interface ActionButton {
	custom_id: string;
	label: string;
	style: (typeof ButtonStyle)[keyof typeof ButtonStyle];
	type: typeof ComponentType.Button;
}

export interface ActionRow {
	components: (LinkButton | ActionButton)[];
	type: typeof ComponentType.ActionRow;
}

export interface MessageData {
	/** Always empty: an answer never pings anyone. */
	allowed_mentions: { parse: never[] };
	components?: ActionRow[];
	content?: string;
	embeds?: Embed[];
	flags?: number;
}

export type InteractionResponse =
	| { type: typeof ResponseType.Pong }
	| { type: typeof ResponseType.ChannelMessage; data: MessageData }
	| { type: typeof ResponseType.UpdateMessage; data: MessageData }
	| {
			type: typeof ResponseType.AutocompleteResult;
			data: { choices: { name: string; value: string }[] };
	  };

/** The Discord user who ran the command or pressed the button. */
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
