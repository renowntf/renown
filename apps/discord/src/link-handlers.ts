import {
	callerOf,
	ComponentType,
	EPHEMERAL,
	type Interaction,
	type InteractionResponse,
	LINK_BUTTON,
	ResponseType,
} from "./discord-api";
import { noticeEmbed } from "./embeds";
import { type BotContext, refusal, reply } from "./reply";
import { COLORS, plain } from "./style";

// /link and /unlink. The bot never takes a SteamID on trust: /link gives the
// caller a one-time page on the site (signed code, single use, short lived)
// and the link is made only there, by the Steam account signed in to the
// site. Discord vouches for the Discord side: the interactions route checks
// Discord's signature before any of this runs.

export const NO_CALLER = "Renown could not tell who ran this command.";
export const ALREADY_LINKED =
	"Your Discord account is already linked to a Steam account. Run /unlink first to link another.";
export const UNLINKED =
	"Your Discord account is no longer linked to a Steam account. Run /link to link one again.";
export const NOT_LINKED =
	"Your Discord account is not linked to a Steam account. Run /link to link one.";

/** The caller's Discord name, as shown on the site's confirm page. */
function callerName(interaction: Interaction): string {
	const user = callerOf(interaction);
	return (user?.global_name || user?.username || "").trim() || "Discord user";
}

export async function linkCommand(
	interaction: Interaction,
	ctx: BotContext
): Promise<InteractionResponse> {
	const caller = callerOf(interaction);
	if (!caller?.id) {
		return refusal(NO_CALLER);
	}
	if (await ctx.data.linkedSteamId(caller.id)) {
		return refusal(ALREADY_LINKED);
	}
	const started = await ctx.data.startLink({
		id: caller.id,
		name: callerName(interaction),
	});
	const minutes = Math.max(
		1,
		Math.round((started.expiresAt - Date.now()) / 60_000)
	);
	const embed = noticeEmbed(
		[
			`Open the page below in the browser where you are signed in to Renown with Steam, then press Link. It works once and ends <t:${Math.floor(started.expiresAt / 1000)}:R> (${minutes} min).`,
			`Only you should open it: whoever confirms it links their Steam account to ${plain(callerName(interaction))}.`,
		].join("\n\n"),
		COLORS.blue
	);
	return {
		data: {
			allowed_mentions: { parse: [] },
			components: [
				{
					components: [
						{
							label: "Link my Steam account",
							style: LINK_BUTTON,
							type: ComponentType.Button,
							url: started.url,
						},
					],
					type: ComponentType.ActionRow,
				},
			],
			embeds: [{ ...embed, title: "Link your Steam account" }],
			flags: EPHEMERAL,
		},
		type: ResponseType.ChannelMessage,
	};
}

export async function unlinkCommand(
	interaction: Interaction,
	ctx: BotContext
): Promise<InteractionResponse> {
	const caller = callerOf(interaction);
	if (!caller?.id) {
		return refusal(NO_CALLER);
	}
	return (await ctx.data.unlink(caller.id))
		? reply([noticeEmbed(UNLINKED, COLORS.blue)], { ephemeral: true })
		: refusal(NOT_LINKED);
}
