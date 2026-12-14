import type { LinkAsk } from "./data";
import {
	type ActionRow,
	ButtonStyle,
	ComponentType,
	callerOf,
	type Embed,
	EPHEMERAL,
	type Interaction,
	type InteractionResponse,
	LINK_BUTTON,
	ResponseType,
} from "./discord-api";
import { noticeEmbed } from "./embeds";
import { type BotContext, refusal, reply } from "./reply";
import { COLORS, plain } from "./style";

// /link and /unlink, and the buttons under the /link answer. The bot never
// takes a SteamID on trust, and the link page alone links nothing:
//
// 1. /link gives the caller a one-time page on the site (signed code, single
//    use, short lived), in an answer only they see.
// 2. On the page a merc signed in with Steam presses Link. That only records
//    which Steam account asked.
// 3. Back in Discord the caller presses Finish linking, sees that Steam
//    account, and says yes or no. Only a yes makes the link.
//
// So a page that reaches someone else cannot link their Steam account to the
// caller: the caller is shown the account and has the last word. Discord
// vouches for who the caller is on every step: the interactions route checks
// Discord's signature before any of this runs, and each button acts only for
// the Discord user who pressed it, on their own open page.

export const NO_CALLER = "Renown could not tell who ran this command.";
export const ALREADY_LINKED =
	"Your Discord account is already linked to a Steam account. Run /unlink first to link another.";
export const UNLINKED =
	"Your Discord account is no longer linked to a Steam account. Run /link to link one again.";
export const NOT_LINKED =
	"Your Discord account is not linked to a Steam account. Run /link to link one.";
export const NOT_YOURS =
	"Only the person who ran /link can use these buttons. Run /link yourself to link your own account.";
export const NO_PAGE =
	"Your link page has ended or was used. Run /link for a new one.";
export const NOT_ASKED =
	"No Steam account has pressed Link on your page yet. Open the page, press Link there, then press Finish linking again.";
export const DECLINED =
	"Nothing was linked, and that link page no longer works. Run /link for a new one. If you did not press Link on the page yourself, someone else opened it.";
export const UNKNOWN_BUTTON = "Renown does not know that button.";

/** The buttons' ids. A yes carries the Steam account the caller was shown. */
export const LINK_CHECK = "link:check";
export const LINK_NO = "link:no";
export const LINK_YES = "link:yes:";

const STEAM_ID = /^\d{17}$/;

/** The caller's Discord name, as shown on the site's confirm page. */
function callerName(interaction: Interaction): string {
	const user = callerOf(interaction);
	return (user?.global_name || user?.username || "").trim() || "Discord user";
}

function row(...components: ActionRow["components"]): ActionRow {
	return { components, type: ComponentType.ActionRow };
}

/**
 * The answer that replaces the /link message the pressed button is on. That
 * message was sent to the caller only, and a change keeps it so.
 */
function update(embed: Embed, components: ActionRow[]): InteractionResponse {
	return {
		data: { allowed_mentions: { parse: [] }, components, embeds: [embed] },
		type: ResponseType.UpdateMessage,
	};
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
	const name = callerName(interaction);
	const started = await ctx.data.startLink({
		handle: caller.username?.trim() || null,
		id: caller.id,
		name,
	});
	const embed = noticeEmbed(
		[
			"**1.** Open the page below in the browser where you are signed in to Renown with Steam, and press Link there.",
			"**2.** Come back to this message and press Finish linking. Renown shows you the Steam account that pressed Link, and links it only when you say yes.",
			`The page works once and ends <t:${Math.floor(started.expiresAt / 1000)}:R>. The page alone links nothing: only you, here in Discord, can finish the link to ${plain(name)}.`,
		].join("\n\n"),
		COLORS.blue
	);
	return {
		data: {
			allowed_mentions: { parse: [] },
			components: [
				row(
					{
						label: "Open the link page",
						style: LINK_BUTTON,
						type: ComponentType.Button,
						url: started.url,
					},
					{
						custom_id: LINK_CHECK,
						label: "Finish linking",
						style: ButtonStyle.Primary,
						type: ComponentType.Button,
					}
				),
			],
			embeds: [{ ...embed, title: "Link your Steam account" }],
			flags: EPHEMERAL,
		},
		type: ResponseType.ChannelMessage,
	};
}

/** The Steam account that pressed Link, for the caller to accept or refuse. */
function askAnswer(asked: LinkAsk): InteractionResponse {
	const embed = noticeEmbed(
		[
			`**${plain(asked.name)}**`,
			`SteamID ${asked.steamId}`,
			`https://steamcommunity.com/profiles/${asked.steamId}`,
			"",
			"This Steam account pressed Link on your page. Press Yes only if it is your own Steam account. If it is not, someone else opened your page: press No.",
		].join("\n"),
		COLORS.blue
	);
	return update({ ...embed, title: "Link this Steam account?" }, [
		row(
			{
				custom_id: `${LINK_YES}${asked.steamId}`,
				label: "Yes, link it",
				style: ButtonStyle.Success,
				type: ComponentType.Button,
			},
			{
				custom_id: LINK_NO,
				label: "No, not mine",
				style: ButtonStyle.Danger,
				type: ComponentType.Button,
			}
		),
	]);
}

/** The Discord user whose /link made the message a button is on, if known. */
function messageOwner(interaction: Interaction): string | null {
	const { message } = interaction;
	return (
		message?.interaction_metadata?.user?.id ??
		message?.interaction_metadata?.user_id ??
		message?.interaction?.user?.id ??
		null
	);
}

/**
 * A button under the /link answer. Each acts for the Discord user who pressed
 * it and on their own open page only, so a button on someone else's message
 * does nothing for or to that person.
 */
export async function linkButton(
	interaction: Interaction,
	ctx: BotContext
): Promise<InteractionResponse> {
	const caller = callerOf(interaction);
	if (!caller?.id) {
		return refusal(NO_CALLER);
	}
	const owner = messageOwner(interaction);
	if (owner !== null && owner !== caller.id) {
		return refusal(NOT_YOURS);
	}
	const id = interaction.data?.custom_id ?? "";
	if (id === LINK_NO) {
		await ctx.data.declineLink(caller.id);
		return update(noticeEmbed(DECLINED, COLORS.dark), []);
	}
	if (id === LINK_CHECK) {
		const pending = await ctx.data.pendingLink(caller.id);
		if (!pending) {
			return refusal(NO_PAGE);
		}
		return pending.asked ? askAnswer(pending.asked) : refusal(NOT_ASKED);
	}
	if (!id.startsWith(LINK_YES)) {
		return refusal(UNKNOWN_BUTTON);
	}
	const steamId = id.slice(LINK_YES.length);
	if (!STEAM_ID.test(steamId)) {
		return refusal(UNKNOWN_BUTTON);
	}
	// The name shown again comes from the page's own record, not the button.
	const pending = await ctx.data.pendingLink(caller.id);
	const asked = pending?.asked?.steamId === steamId ? pending.asked : null;
	if (!(asked && (await ctx.data.confirmLink(caller.id, steamId)))) {
		return refusal(NO_PAGE);
	}
	const embed = noticeEmbed(
		`Your Discord account is now linked to **${plain(asked.name)}** (SteamID ${asked.steamId}). /rank, /profile, /stats, /locker, /bars, /equip and /unequip use it now. Run /unlink to remove the link.`,
		COLORS.blue
	);
	return update({ ...embed, title: "Steam account linked" }, []);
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
