import type {
	CosmeticLoadout,
	CosmeticSlot,
	PlaylistState,
	PrestigeState,
	StatKey,
} from "@renown/game-data";

import type { BoardId } from "./commands";

// What the command handlers read and change, as one port. source-boards.ts
// and source-mercs.ts hold the reads over the API's public routes; the
// server builds the real port (apps/server/src/discord/data.ts) and the tests
// pass a fake (fakes.ts).
// Every answer here is public on renown.tf already, except `linkedSteamId`,
// the link calls, `ownLocker` (with the bar balance) and the equip calls,
// which act for the caller's own account.

export interface Merc {
	steamId: string;
	displayName: string;
}

export interface MercRank extends Merc {
	careerLevel: number;
	prestige: PrestigeState;
	seasonLevel: number;
	seasonNumber: number | null;
	stars: number;
	/** The season star title held, or "". */
	starTitle: string;
	/** Places on the boards; null when the merc is not on one. */
	careerPlace: number | null;
	seasonPlace: number | null;
	/** ISO 3166-1 alpha-2, or null when unknown or hidden. */
	country: string | null;
}

export interface BoardQuery {
	board: BoardId;
	country?: string;
	classId?: string;
	weaponId?: string;
	missionId?: string;
	mapId?: string;
}

export interface BoardRow {
	place: number;
	displayName: string;
	steamId?: string;
	value: number;
	/** "level", "levels", "waves", "seconds", "ms". */
	unit: string;
	country?: string | null;
	classId?: string | null;
	/** One more short fact: a Strange rank, a squad size. */
	note?: string;
}

export type BoardAnswer =
	/** No rows (a board the data gate keeps closed has none): the handler
	 * refuses it, so an empty board is never offered. */
	| { kind: "ok"; title: string; rows: BoardRow[] }
	/** The API has no such board, or not with this filter. */
	| { kind: "closed"; reason: string }
	| { kind: "unavailable" };

export interface ShowcaseLine {
	label: string;
}

export interface MercProfile extends Merc {
	careerLevel: number;
	seasonLevel: number;
	prestige: PrestigeState;
	/** The title the merc wears, by name. */
	equippedTitle: string | null;
	/** Titles held, by name. */
	titles: string[];
	showcase: ShowcaseLine[];
	stats: Partial<Record<StatKey, number>> | null;
	country: string | null;
}

export interface MercStats extends Merc {
	stats: Partial<Record<StatKey, number>> | null;
}

export interface ClassLine extends Merc {
	classId: string;
	level: number;
	maxed: boolean;
	seconds: number;
	/** The class's weapon counts added up (kills, damage, healing...). */
	stats: Readonly<Record<string, number>>;
	/** Its best weapons by level. */
	weapons: { id: string; level: number; strange: string }[];
}

export interface LiveServer {
	id: string;
	label: string;
	mapId: string;
	mission: string;
	mode: "rift" | "expedition" | "aot";
	playlistId?: string;
	players: number;
	maxPlayers: number;
	status: "live" | "starting" | "quiet";
	/** Null before the servers open, or when the server gave none. */
	connectAddress: string | null;
	wave?: number | null;
}

export interface LockerView extends Merc {
	/** Earned item ids (bought ones stay private, like the site's answer). */
	earned: string[];
	equipped: CosmeticLoadout;
}

/** The caller's own Locker: everything they own, for /equip, and /bars. */
export interface OwnLocker {
	/** Australium bars in the wallet, as the site's Mann Co. Store shows them. */
	bars: number;
	owned: string[];
	equipped: CosmeticLoadout;
}

export type EquipResult = { ok: true } | { ok: false; error: string };

/** The Discord user who asked to link, as Discord vouched for them. */
export interface LinkCaller {
	id: string;
	/** Their Discord name, shown on the confirm page. */
	name: string;
}

/**
 * A started link: the one-time page where the caller, signed in to the site
 * with Steam, confirms. The page's code is single use and ends at `expiresAt`.
 */
export interface LinkStart {
	url: string;
	/** Unix milliseconds. */
	expiresAt: number;
}

export interface DiscordData {
	/** A merc Renown knows (signed in or played), with their name. */
	findMerc(steamId: string): Promise<Merc | null>;
	/** A Steam vanity name to its SteamID64, or null. */
	resolveVanity(name: string): Promise<string | null>;
	/** The Steam account linked to a Discord user, or null. */
	linkedSteamId(discordUserId: string): Promise<string | null>;
	/** Starts a link for the caller; the site's signed-in page finishes it. */
	startLink(caller: LinkCaller): Promise<LinkStart>;
	/** Removes the caller's link; false when there was none. */
	unlink(discordUserId: string): Promise<boolean>;
	rank(merc: Merc): Promise<MercRank | null>;
	board(query: BoardQuery): Promise<BoardAnswer>;
	profile(merc: Merc): Promise<MercProfile | null>;
	stats(merc: Merc): Promise<MercStats | null>;
	classStats(merc: Merc, classId: string): Promise<ClassLine | null>;
	live(): Promise<LiveServer[] | null>;
	playlists(): Promise<readonly PlaylistState[] | null>;
	locker(merc: Merc): Promise<LockerView | null>;
	ownLocker(steamId: string): Promise<OwnLocker | null>;
	/** The site Locker's equip rules: only owned (or free) items. */
	equip(
		steamId: string,
		slot: CosmeticSlot,
		itemId: string | null
	): Promise<EquipResult>;
}
