// The parts of Discord's interactions API the Renown bot uses: what Discord
// posts to the interactions endpoint and what the endpoint answers. See
// https://discord.com/developers/docs/interactions/receiving-and-responding.
// Plain types and numbers only, so the handlers and tests need no Discord
// library.

export const InteractionType = {
	ApplicationCommand: 2,
	Autocomplete: 4,
	MessageComponent: 3,
	/** A form the bot opened was sent (/report's). */
	ModalSubmit: 5,
	Ping: 1,
} as const;

export const ResponseType = {
	AutocompleteResult: 8,
	ChannelMessage: 4,
	/** Opens a form for the caller (only as the first answer). */
	Modal: 9,
	Pong: 1,
	/** Answers a button press by changing the message the button is on. */
	UpdateMessage: 7,
} as const;

export const OptionType = {
	/** A file the caller attached to the command. */
	Attachment: 11,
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

/** A file attached to a command, as Discord resolved it. */
export interface DiscordAttachment {
	content_type?: string;
	filename: string;
	id: string;
	size: number;
	url: string;
}

/** A sent form's rows: one text input each, by the id the bot gave it. */
export interface ModalRow {
	components?: { custom_id?: string; type: number; value?: string }[];
	type: number;
}

export interface Interaction {
	application_id?: string;
	channel_id?: string;
	data?: {
		/** A slash command's name. */
		name?: string;
		/** A pressed button's or a sent form's id, as the bot set it. */
		custom_id?: string;
		/** A sent form's fields. */
		components?: ModalRow[];
		options?: InteractionOption[];
		resolved?: {
			attachments?: Record<string, DiscordAttachment>;
			users?: Record<string, DiscordUser>;
		};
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
	TextInput: 4,
} as const;

/** A text field of a form: one line (1) or a paragraph (2). */
export interface TextInput {
	custom_id: string;
	label: string;
	max_length?: number;
	min_length?: number;
	placeholder?: string;
	required?: boolean;
	style: 1 | 2;
	type: typeof ComponentType.TextInput;
}

/** A form the bot opens: at most five rows of one text field each. */
export interface ModalData {
	components: { components: [TextInput]; type: typeof ComponentType.ActionRow }[];
	/** At most 100 characters; it comes back with the sent form. */
	custom_id: string;
	title: string;
}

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
	| { type: typeof ResponseType.Modal; data: ModalData }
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

/** A sent form's values, by the id of each text field. */
export function modalValues(interaction: Interaction): Record<string, string> {
	const out: Record<string, string> = {};
	for (const row of interaction.data?.components ?? []) {
		for (const field of row.components ?? []) {
			if (field.custom_id && typeof field.value === "string") {
				out[field.custom_id] = field.value;
			}
		}
	}
	return out;
}

/** The files attached to a command's attachment options, in option order. */
export function attachmentsOf(interaction: Interaction): DiscordAttachment[] {
	const resolved = interaction.data?.resolved?.attachments ?? {};
	return (interaction.data?.options ?? []).flatMap((option) => {
		const file =
			option.type === OptionType.Attachment && typeof option.value === "string"
				? resolved[option.value]
				: undefined;
		return file ? [file] : [];
	});
}
