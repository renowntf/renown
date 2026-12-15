import { isLevelClass } from "@renown/game-data";

import { isBoardId, isPublicCommand } from "./commands";
import type { BoardQuery } from "./data";
import {
	callerOf,
	type Interaction,
	type InteractionResponse,
	InteractionType,
	optionsOf,
	ResponseType,
} from "./discord-api";
import {
	boardEmbed,
	classStatsEmbed,
	emptyBoardLine,
	liveEmbed,
	noticeEmbed,
	playlistEmbeds,
	profileEmbed,
	rankEmbed,
	statsEmbed,
} from "./embeds";
import { linkButton, linkCommand, unlinkCommand } from "./link-handlers";
import {
	barsCommand,
	equipAutocomplete,
	equipCommand,
	lockerCommand,
	unequipCommand,
} from "./locker-handlers";
import { resolvePlayer } from "./player";
import { REPORT_FORM, reportCommand, reportSubmit } from "./report-handlers";
import {
	type BotContext,
	privately,
	refusal,
	reply,
	UNAVAILABLE,
} from "./reply";

// One handler per slash command, and the dispatcher the interactions route
// calls once a request is verified. Handlers read through the data port only,
// so the tests run them on fake data. The dispatcher also decides who sees an
// answer: only a command listed as public (commands.ts) may post in the
// channel; every other answer, and every button's, goes to the caller only.

export type { BotContext } from "./reply";

type Handler = (
	interaction: Interaction,
	ctx: BotContext
) => Promise<InteractionResponse>;

/** The merc the `player` option names, or the refusal to answer with. */
async function playerOf(interaction: Interaction, ctx: BotContext) {
	return resolvePlayer(
		ctx.data,
		optionsOf(interaction).player,
		callerOf(interaction)?.id ?? null
	);
}

const rank: Handler = async (interaction, ctx) => {
	const resolved = await playerOf(interaction, ctx);
	if (!resolved.ok) {
		return refusal(resolved.message);
	}
	const answer = await ctx.data.rank(resolved.merc);
	return answer
		? reply([rankEmbed(answer, ctx.siteUrl)])
		: refusal(UNAVAILABLE);
};

const ID_PATTERNS = {
	country: /^[A-Za-z]{2}$/,
	map: /^[a-z0-9_]{1,64}$/,
	mission: /^[A-Za-z0-9_.-]{1,96}$/,
	weapon: /^[a-z0-9-]{1,64}$/,
} as const;

/** The board query from the options, or the line that says what is missing. */
export function boardQueryOf(
	options: Record<string, string | number | boolean>
): BoardQuery | string {
	const board = options.board ?? "season";
	if (!isBoardId(board)) {
		return "No such board.";
	}
	const text = (name: string) => {
		const value = options[name];
		return typeof value === "string" && value.trim() ? value.trim() : undefined;
	};
	const country = text("country");
	const classId = text("class")?.toLowerCase();
	const weaponId = text("weapon")?.toLowerCase();
	const missionId = text("mission");
	const mapId = text("map")?.toLowerCase();
	if (country && !ID_PATTERNS.country.test(country)) {
		return "A country is two letters, such as SG or DE.";
	}
	if (classId && !isLevelClass(classId)) {
		return "No such class.";
	}
	if (weaponId && !ID_PATTERNS.weapon.test(weaponId)) {
		return "A weapon is its id, such as rocket-launcher.";
	}
	if (missionId && !ID_PATTERNS.mission.test(missionId)) {
		return "A mission is its id, such as mvm_decoy_advanced.";
	}
	if (mapId && !ID_PATTERNS.map.test(mapId)) {
		return "A map is its file name, such as mvm_decoy.";
	}
	if ((board === "class" || board === "quartermaster") && !classId) {
		return "Pick a class for this board.";
	}
	if (board === "weapon" && !weaponId) {
		return "Name a weapon for this board.";
	}
	if (board === "clear" && !missionId) {
		return "Name a mission for timed clears.";
	}
	if (board === "map" && !mapId) {
		return "Name a map for this board.";
	}
	return {
		board,
		...(country ? { country: country.toUpperCase() } : {}),
		...(classId && (board === "class" || board === "quartermaster")
			? { classId }
			: {}),
		...(weaponId && board === "weapon" ? { weaponId } : {}),
		...(missionId && board === "clear" ? { missionId } : {}),
		...(mapId && (board === "map" || board === "mission") ? { mapId } : {}),
	};
}

const leaderboard: Handler = async (interaction, ctx) => {
	const query = boardQueryOf(optionsOf(interaction));
	if (typeof query === "string") {
		return refusal(query);
	}
	const answer = await ctx.data.board(query);
	if (answer.kind === "closed") {
		return refusal(answer.reason);
	}
	if (answer.kind === "unavailable") {
		return refusal(UNAVAILABLE);
	}
	// A board with no rows is never offered, worldwide or for one country.
	if (answer.rows.length === 0) {
		return refusal(emptyBoardLine(query));
	}
	return reply([boardEmbed(query, answer.title, answer.rows, ctx.siteUrl)]);
};

const profile: Handler = async (interaction, ctx) => {
	const resolved = await playerOf(interaction, ctx);
	if (!resolved.ok) {
		return refusal(resolved.message);
	}
	const answer = await ctx.data.profile(resolved.merc);
	return answer
		? reply([profileEmbed(answer, ctx.siteUrl)])
		: refusal(UNAVAILABLE);
};

const stats: Handler = async (interaction, ctx) => {
	const classId = optionsOf(interaction).class;
	if (classId !== undefined && !isLevelClass(classId)) {
		return refusal("No such class.");
	}
	const resolved = await playerOf(interaction, ctx);
	if (!resolved.ok) {
		return refusal(resolved.message);
	}
	if (classId !== undefined) {
		const line = await ctx.data.classStats(resolved.merc, classId);
		return line
			? reply([classStatsEmbed(line, ctx.siteUrl)])
			: refusal(UNAVAILABLE);
	}
	const answer = await ctx.data.stats(resolved.merc);
	return answer
		? reply([statsEmbed(answer, ctx.siteUrl)])
		: refusal(UNAVAILABLE);
};

const live: Handler = async (_interaction, ctx) => {
	const servers = await ctx.data.live();
	return servers
		? reply([liveEmbed(servers, ctx.siteUrl)])
		: refusal(UNAVAILABLE);
};

const playlist: Handler = async (_interaction, ctx) => {
	const states = await ctx.data.playlists();
	return states
		? reply(playlistEmbeds(states, ctx.siteUrl))
		: refusal(UNAVAILABLE);
};

export const HANDLERS: Readonly<Record<string, Handler>> = {
	bars: barsCommand,
	equip: equipCommand,
	leaderboard,
	link: linkCommand,
	live,
	locker: lockerCommand,
	playlist,
	profile,
	rank,
	report: reportCommand,
	stats,
	unequip: unequipCommand,
	unlink: unlinkCommand,
};

/**
 * Answers one VERIFIED interaction. The route must check Discord's signature
 * before it calls this; nothing here trusts the caller's identity otherwise.
 */
export async function handleInteraction(
	interaction: Interaction,
	ctx: BotContext
): Promise<InteractionResponse> {
	if (interaction.type === InteractionType.Ping) {
		return { type: ResponseType.Pong };
	}
	const name = interaction.data?.name ?? "";
	if (interaction.type === InteractionType.Autocomplete) {
		return name === "equip"
			? await equipAutocomplete(interaction, ctx).catch(() => ({
					data: { choices: [] },
					type: ResponseType.AutocompleteResult,
				}))
			: { data: { choices: [] }, type: ResponseType.AutocompleteResult };
	}
	if (interaction.type === InteractionType.ModalSubmit) {
		// The only form the bot opens is /report's.
		const id = interaction.data?.custom_id ?? "";
		if (!(id === REPORT_FORM || id.startsWith(`${REPORT_FORM}:`))) {
			return refusal("Renown does not know that form.");
		}
		try {
			return privately(await reportSubmit(interaction, ctx));
		} catch {
			return refusal(UNAVAILABLE);
		}
	}
	if (interaction.type === InteractionType.MessageComponent) {
		// The only buttons the bot sends are the ones under /link.
		try {
			return privately(await linkButton(interaction, ctx));
		} catch {
			return refusal(UNAVAILABLE);
		}
	}
	const handler =
		interaction.type === InteractionType.ApplicationCommand &&
		Object.hasOwn(HANDLERS, name)
			? HANDLERS[name]
			: undefined;
	if (!handler) {
		return reply([noticeEmbed("Renown does not know that command.")], {
			ephemeral: true,
		});
	}
	try {
		const answer = await handler(interaction, ctx);
		return isPublicCommand(name) ? answer : privately(answer);
	} catch {
		return refusal(UNAVAILABLE);
	}
}
