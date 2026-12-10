import type { DiscordData } from "./data";
import {
	EMBED_LIMITS,
	EPHEMERAL,
	type Embed,
	type InteractionResponse,
	ResponseType,
} from "./discord-api";
import { noticeEmbed } from "./embeds";
import { COLORS } from "./style";

// How a handler answers. An answer never pings anyone, and refusals are
// ephemeral (only the caller sees them), so a typo never spams a channel.

export interface BotContext {
	data: DiscordData;
	/** The site, such as https://renown.tf, for links and item art. */
	siteUrl: string;
}

export const LINK_SOON =
	"Linking your Discord account to your Steam account opens soon. Until then, name a player with a Steam link, a SteamID64 or a vanity name.";
export const LINK_FIRST = "Link your Steam account first (opens soon).";
export const UNAVAILABLE =
	"Renown could not answer right now. Try again in a minute.";

/** Text of all embeds as Discord counts it toward the 6000 limit. */
function embedLength(embed: Embed): number {
	return (
		(embed.title?.length ?? 0) +
		(embed.description?.length ?? 0) +
		(embed.footer?.text.length ?? 0) +
		(embed.author?.name.length ?? 0) +
		(embed.fields ?? []).reduce(
			(sum, field) => sum + field.name.length + field.value.length,
			0
		)
	);
}

/** Embeds within Discord's limits: at most 10, and 6000 characters together. */
export function fitEmbeds(embeds: readonly Embed[]): Embed[] {
	const out: Embed[] = [];
	let total = 0;
	for (const embed of embeds.slice(0, 10)) {
		const fields = (embed.fields ?? []).slice(0, EMBED_LIMITS.fields);
		const trimmed = { ...embed, ...(embed.fields ? { fields } : {}) };
		const length = embedLength(trimmed);
		if (total + length > EMBED_LIMITS.total) {
			break;
		}
		total += length;
		out.push(trimmed);
	}
	return out;
}

export function reply(
	embeds: readonly Embed[],
	options: { ephemeral?: boolean } = {}
): InteractionResponse {
	return {
		data: {
			allowed_mentions: { parse: [] },
			embeds: fitEmbeds(embeds),
			...(options.ephemeral ? { flags: EPHEMERAL } : {}),
		},
		type: ResponseType.ChannelMessage,
	};
}

/** A one-line answer only the caller sees. */
export function refusal(text: string): InteractionResponse {
	return reply([noticeEmbed(text, COLORS.dark)], { ephemeral: true });
}
