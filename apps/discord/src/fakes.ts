import type { CosmeticSlot, PlaylistState } from "@renown/game-data";
import { careerPrestige, cosmeticItem } from "@renown/game-data";

import type {
	BoardQuery,
	BoardRow,
	DiscordData,
	LinkCaller,
	LiveServer,
	Merc,
} from "./data";
import {
	EPHEMERAL,
	type Embed,
	type Interaction,
	type InteractionOption,
	type InteractionResponse,
	InteractionType,
	OptionType,
	ResponseType,
} from "./discord-api";
import { handleInteraction } from "./handlers";

// A fake data port for the Discord bot tests, and the helpers that run a
// command on it and read the answer. Example data only: the mercs, Discord
// ids, servers and numbers below are made up.

export const SITE = "https://renown.example";

/** How long the fake's link pages last, as the real one's do. */
export const LINK_MINUTES = 10;

export const ada: Merc = {
	displayName: "Example Ada",
	steamId: "76561198000007001",
};
export const ben: Merc = {
	displayName: "Example *Ben* <@1>",
	steamId: "76561198000007002",
};

/** Discord users: Ada's is linked, the stranger's is not. */
export const ADA_DISCORD = "300000000000000001";
export const STRANGER_DISCORD = "300000000000000009";

export interface FakeState {
	links: Map<string, string>;
	mercs: Map<string, Merc>;
	vanity: Map<string, string>;
	boards: Map<string, BoardRow[]>;
	/** Boards the fake API does not have. */
	closedBoards: Set<string>;
	/** Links started with /link, by the caller. */
	linkStarts: LinkCaller[];
	live: LiveServer[] | null;
	playlists: readonly PlaylistState[] | null;
	owned: Map<string, string[]>;
	/** Australium bars per merc; a merc with none has 0. */
	bars: Map<string, number>;
	equipped: Map<string, Partial<Record<CosmeticSlot, string>>>;
	equipCalls: { steamId: string; slot: string; itemId: string | null }[];
	/** When set, every read throws, as a database outage would. */
	down: boolean;
}

export function fakeState(): FakeState {
	return {
		bars: new Map(),
		boards: new Map(),
		closedBoards: new Set(),
		down: false,
		equipCalls: [],
		equipped: new Map(),
		linkStarts: [],
		links: new Map([[ADA_DISCORD, ada.steamId]]),
		live: [],
		mercs: new Map([
			[ada.steamId, ada],
			[ben.steamId, ben],
		]),
		owned: new Map(),
		playlists: [],
		vanity: new Map([["exampleada", ada.steamId]]),
	};
}

export function fakeData(state: FakeState): DiscordData {
	const guard = () => {
		if (state.down) {
			throw new Error("Example outage");
		}
	};
	return {
		async board(query: BoardQuery) {
			guard();
			if (state.closedBoards.has(query.board)) {
				return { kind: "closed", reason: "Example: no such board." };
			}
			const rows = (state.boards.get(query.board) ?? []).filter(
				(row) => !query.country || row.country === query.country
			);
			return { kind: "ok", rows, title: `Board ${query.board}` };
		},
		async classStats(merc, classId) {
			guard();
			return {
				...merc,
				classId,
				level: 12,
				maxed: false,
				seconds: 7260,
				stats: { damage: 45000, kills: 310 },
				weapons: [{ id: "rocket-launcher", level: 9, strange: "Hale's Own" }],
			};
		},
		async equip(steamId, slot, itemId) {
			guard();
			state.equipCalls.push({ itemId, slot, steamId });
			if (itemId && !state.owned.get(steamId)?.includes(itemId)) {
				return { error: "Not in your backpack", ok: false };
			}
			const look = state.equipped.get(steamId) ?? {};
			if (itemId) {
				look[slot] = itemId;
			} else {
				delete look[slot];
			}
			state.equipped.set(steamId, look);
			return { ok: true };
		},
		async findMerc(steamId) {
			guard();
			return state.mercs.get(steamId) ?? null;
		},
		async linkedSteamId(discordUserId) {
			return state.links.get(discordUserId) ?? null;
		},
		async live() {
			guard();
			return state.live;
		},
		async locker(merc) {
			guard();
			const owned = state.owned.get(merc.steamId) ?? [];
			return {
				...merc,
				earned: owned.filter(
					(id) => cosmeticItem(id)?.source.kind === "earned"
				),
				equipped: state.equipped.get(merc.steamId) ?? {},
			};
		},
		async ownLocker(steamId) {
			guard();
			return {
				bars: state.bars.get(steamId) ?? 0,
				equipped: state.equipped.get(steamId) ?? {},
				owned: state.owned.get(steamId) ?? [],
			};
		},
		async playlists() {
			guard();
			return state.playlists;
		},
		async profile(merc) {
			guard();
			return {
				...merc,
				careerLevel: 42,
				country: "SG",
				equippedTitle: "Example Title",
				prestige: careerPrestige(5_000_000),
				seasonLevel: 17,
				showcase: [{ label: "Soldier mastery, rank 3" }],
				stats: { damage: 120000, missionsCompleted: 9, robotsKilled: 800 },
				titles: ["Overtime", "Veteran Soldier"],
			};
		},
		async rank(merc) {
			guard();
			return {
				...merc,
				careerLevel: 42,
				careerPlace: 3,
				country: "SG",
				prestige: careerPrestige(5_000_000),
				seasonLevel: 17,
				seasonNumber: 1,
				seasonPlace: null,
				starTitle: "",
				stars: 2,
			};
		},
		async resolveVanity(name) {
			return state.vanity.get(name.toLowerCase()) ?? null;
		},
		async startLink(caller) {
			guard();
			state.linkStarts.push(caller);
			return {
				expiresAt: Date.now() + LINK_MINUTES * 60_000,
				url: `${SITE}/account/discord#example-code-${state.linkStarts.length}`,
			};
		},
		async stats(merc) {
			guard();
			return merc.steamId === ben.steamId
				? { ...merc, stats: null }
				: {
						...merc,
						stats: {
							bestWave: 31,
							robotsKilled: 800,
							timePlayedSeconds: 36_000,
						},
					};
		},
		async unlink(discordUserId) {
			guard();
			return state.links.delete(discordUserId);
		},
	};
}

/** A slash command as Discord posts it, from a user in a server. */
export function command(
	name: string,
	options: Record<string, string> = {},
	userId = ADA_DISCORD
): Interaction {
	const list: InteractionOption[] = Object.entries(options).map(
		([key, value]) => ({
			name: key,
			type: OptionType.String,
			value,
		})
	);
	return {
		data: { name, options: list },
		guild_id: "400000000000000001",
		id: "500000000000000001",
		member: { user: { id: userId, username: "example" } },
		type: InteractionType.ApplicationCommand,
	};
}

/** Discord asking for a command's choices while `option` is being typed. */
export function autocomplete(
	name: string,
	option: string,
	typed: string,
	userId = ADA_DISCORD
): Interaction {
	const asked = command(name, { [option]: typed }, userId);
	return {
		...asked,
		data: {
			name,
			options: (asked.data?.options ?? []).map((entry) => ({
				...entry,
				focused: true,
			})),
		},
		type: InteractionType.Autocomplete,
	};
}

/** The bot's answer to one interaction, on the fake data in `state`. */
export function runOn(
	state: FakeState,
	interaction: Interaction
): Promise<InteractionResponse> {
	return handleInteraction(interaction, {
		data: fakeData(state),
		siteUrl: SITE,
	});
}

export function messageOf(response: InteractionResponse) {
	if (response.type !== ResponseType.ChannelMessage) {
		throw new Error(`Expected a message, got type ${response.type}`);
	}
	return response.data;
}

export function embedsOf(response: InteractionResponse): Embed[] {
	return messageOf(response).embeds ?? [];
}

export function textOf(response: InteractionResponse): string {
	return JSON.stringify(embedsOf(response));
}

/** An answer only the caller sees, with `line` as its text when given. */
export function isRefusal(
	response: InteractionResponse,
	line?: string
): boolean {
	const data = messageOf(response);
	return (
		data.flags === EPHEMERAL &&
		(line === undefined || data.embeds?.[0]?.description === line)
	);
}
