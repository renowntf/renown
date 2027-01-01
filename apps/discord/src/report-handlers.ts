import type { ReportFile } from "./data";
import {
	attachmentsOf,
	ComponentType,
	callerOf,
	type DiscordAttachment,
	type Embed,
	type Interaction,
	type InteractionResponse,
	modalValues,
	ResponseType,
	type TextInput,
} from "./discord-api";
import { type BotContext, refusal, reply } from "./reply";
import { COLORS, plain } from "./style";

// /report: a player tells staff about a problem. The command takes up to two
// files (screenshots or text logs) and opens a form for the words, the
// server, the map and when. Sending the form opens a ticket: the answer, only
// the caller sees it, carries its number, and staff answers come later as a
// DM from the bot (the presence service sends them, tickets/ticket-outbox.ts
// on the server), since an interaction can only be answered for 15 minutes.
// A caller who has not linked Steam still gets a ticket; it shows on their
// account page once they link.

export const REPORT_FORM = "report";
export const REPORT_FILE_OPTIONS = ["file", "file2"] as const;
const FIELD = { map: "map", server: "server", text: "text", when: "when" };
/** Discord's limit on a form's custom_id. */
const CUSTOM_ID_MAX = 100;
const DRAFT_KEY = /^[A-Za-z0-9_-]{8,64}$/;

const IMAGE_TYPES = new Set(["image/png", "image/jpeg", "image/webp", "image/gif"]);
const IMAGE_MAX = 4 * 1024 * 1024;
const LOG_MAX = 1024 * 1024;
const DISCORD_CDN = new Set(["cdn.discordapp.com", "media.discordapp.net"]);

export const NO_CALLER = "Renown could not tell who sent this report.";
export const FILE_RULES =
	"Attach screenshots (PNG, JPG, WebP, GIF, at most 4 MB) or text logs (.txt or .log, at most 1 MB).";
export const FILES_GONE =
	"Your report is in, but its files took too long: the form waited over 15 minutes. Run /report again to send them.";

/** A file Discord resolved, as a report file, or null when it breaks the rules. */
export function reportFileOf(file: DiscordAttachment): ReportFile | null {
	const type = (file.content_type ?? "").split(";")[0]?.trim().toLowerCase() ?? "";
	let host = "";
	try {
		const url = new URL(file.url);
		host = url.protocol === "https:" ? url.hostname : "";
	} catch {
		host = "";
	}
	if (!DISCORD_CDN.has(host)) {
		return null;
	}
	const isImage = IMAGE_TYPES.has(type) && file.size <= IMAGE_MAX;
	const isLog =
		type === "text/plain" &&
		/\.(txt|log)$/i.test(file.filename) &&
		file.size <= LOG_MAX;
	if (!(isImage || isLog) || file.size <= 0) {
		return null;
	}
	return {
		contentType: type,
		name: file.filename.slice(0, 100),
		size: file.size,
		url: file.url,
	};
}

function field(
	id: string,
	label: string,
	options: Partial<TextInput> = {}
): { components: [TextInput]; type: typeof ComponentType.ActionRow } {
	return {
		components: [
			{
				custom_id: id,
				label,
				max_length: 80,
				required: false,
				style: 1,
				type: ComponentType.TextInput,
				...options,
			},
		],
		type: ComponentType.ActionRow,
	};
}

/** The form /report opens; its id carries the key of the kept files. */
export function reportModal(draftKey: string | null): InteractionResponse {
	const customId = draftKey ? `${REPORT_FORM}:${draftKey}` : REPORT_FORM;
	return {
		data: {
			components: [
				field(FIELD.text, "What happened", {
					max_length: 2000,
					min_length: 3,
					placeholder: "What you did, what you expected and what you saw instead.",
					required: true,
					style: 2,
				}),
				field(FIELD.server, "Server", {
					placeholder: "Empty: the server of your last match",
				}),
				field(FIELD.map, "Map", { placeholder: "Such as mvm_decoy" }),
				field(FIELD.when, "When", { placeholder: "Such as tonight, around 21:00" }),
			],
			custom_id: customId.slice(0, CUSTOM_ID_MAX),
			title: "Report a problem",
		},
		type: ResponseType.Modal,
	};
}

/** /report: checks the files, keeps them, and opens the form. */
export async function reportCommand(
	interaction: Interaction,
	ctx: BotContext
): Promise<InteractionResponse> {
	const caller = callerOf(interaction);
	if (!caller) {
		return refusal(NO_CALLER);
	}
	const attached = attachmentsOf(interaction);
	const files: ReportFile[] = [];
	for (const file of attached) {
		const checked = reportFileOf(file);
		if (!checked) {
			return refusal(FILE_RULES);
		}
		files.push(checked);
	}
	const key = files.length
		? await ctx.data.saveReportDraft(caller.id, files)
		: null;
	return reportModal(key);
}

function line(value: string | undefined): string | null {
	const text = value?.replace(/\s+/g, " ").trim().slice(0, 80);
	return text || null;
}

function sentEmbed(
	number: number,
	facts: { files: number; linked: boolean; map: string | null; server: string | null; placeFrom: string | null },
	siteUrl: string
): Embed {
	const where = [facts.server, facts.map].filter(Boolean).map((part) => plain(String(part)));
	const lines = [
		`Staff read every report. When they answer, the answer comes to you as a DM from this bot, so keep DMs open for it.`,
		where.length
			? `Where: ${where.join(" on ")}${facts.placeFrom === "live" || facts.placeFrom === "session" ? " (your last match)" : ""}`
			: null,
		facts.files
			? `Files: ${facts.files}, added to the ticket now. Staff see it there when one cannot be kept.`
			: null,
		facts.linked
			? `Read it on your account: ${siteUrl.replace(/\/+$/, "")}/account/tickets/${number}`
			: "Link your Steam account with /link to see it on your account page too.",
	];
	return {
		color: COLORS.gold,
		description: lines.filter(Boolean).join("\n\n"),
		title: `Ticket #${number} is open`,
	};
}

/** The /report form, sent: opens the ticket and answers its number. */
export async function reportSubmit(
	interaction: Interaction,
	ctx: BotContext
): Promise<InteractionResponse> {
	const caller = callerOf(interaction);
	if (!caller) {
		return refusal(NO_CALLER);
	}
	const values = modalValues(interaction);
	const text = values[FIELD.text]?.trim() ?? "";
	if (text.length < 3) {
		return refusal("Write a few words about what went wrong.");
	}
	const customId = interaction.data?.custom_id ?? "";
	const key = customId.startsWith(`${REPORT_FORM}:`)
		? customId.slice(REPORT_FORM.length + 1)
		: null;
	const files =
		key && DRAFT_KEY.test(key)
			? await ctx.data.takeReportDraft(caller.id, key)
			: null;
	const steamId = await ctx.data.linkedSteamId(caller.id);
	const result = await ctx.data.openTicket({
		discordUserId: caller.id,
		files: files ?? [],
		map: line(values[FIELD.map]),
		reporterName: caller.global_name ?? caller.username ?? caller.id,
		server: line(values[FIELD.server]),
		steamId,
		text: text.slice(0, 2000),
		when: line(values[FIELD.when]),
	});
	if (!result.ok) {
		return refusal(result.error);
	}
	const embeds = [
		sentEmbed(
			result.number,
			{
				files: files?.length ?? 0,
				linked: steamId !== null,
				map: result.map,
				placeFrom: result.placeFrom,
				server: result.server,
			},
			ctx.siteUrl
		),
	];
	if (key && !files) {
		embeds.push({ color: COLORS.tan, description: FILES_GONE });
	}
	return reply(embeds, { ephemeral: true });
}
