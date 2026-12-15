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
// the link calls, `ownLocker` (with the bar balance), the equip calls and
// the report calls, which act for the caller's own account.

export interface Merc {
	displayName: string;
	steamId: string;
}

export interface MercRank extends Merc {
	careerLevel: number;
	/** Places on the boards; null when the merc is not on one. */
	careerPlace: number | null;
	/** ISO 3166-1 alpha-2, or null when unknown or hidden. */
	country: string | null;
	prestige: PrestigeState;
	seasonLevel: number;
	seasonNumber: number | null;
	seasonPlace: number | null;
	stars: number;
	/** The season star title held, or "". */
	starTitle: string;
}

export interface BoardQuery {
	board: BoardId;
	classId?: string;
	country?: string;
	mapId?: string;
	missionId?: string;
	weaponId?: string;
}

export interface BoardRow {
	classId?: string | null;
	country?: string | null;
	displayName: string;
	/** One more short fact: a Strange rank, a squad size. */
	note?: string;
	place: number;
	steamId?: string;
	/** "level", "levels", "waves", "seconds", "ms". */
	unit: string;
	value: number;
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
	country: string | null;
	/** The title the merc wears, by name. */
	equippedTitle: string | null;
	prestige: PrestigeState;
	seasonLevel: number;
	showcase: ShowcaseLine[];
	stats: Partial<Record<StatKey, number>> | null;
	/** Titles held, by name. */
	titles: string[];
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
	/** Null before the servers open, or when the server gave none. */
	connectAddress: string | null;
	id: string;
	label: string;
	mapId: string;
	maxPlayers: number;
	mission: string;
	mode: "rift" | "expedition" | "aot";
	players: number;
	playlistId?: string;
	status: "live" | "starting" | "quiet";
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
	equipped: CosmeticLoadout;
	owned: string[];
}

export type EquipResult = { ok: true } | { ok: false; error: string };

/** The Discord user who asked to link, as Discord vouched for them. */
export interface LinkCaller {
	/** Their Discord username (the @name), shown beside it; null without one. */
	handle: string | null;
	id: string;
	/** Their Discord name, shown on the confirm page. */
	name: string;
}

/**
 * A started link: the one-time page where a merc, signed in to the site with
 * Steam, asks for the link. The page's code is single use and ends at
 * `expiresAt`. The page alone links nothing: the caller finishes in Discord.
 */
export interface LinkStart {
	/** Unix milliseconds. */
	expiresAt: number;
	url: string;
}

/** The Steam account that pressed Link on a caller's page. */
export interface LinkAsk {
	/** Its name on the site. */
	name: string;
	steamId: string;
}

/** The caller's open link page. */
export interface PendingLink {
	/** Who pressed Link on it, or null while nobody has. */
	asked: LinkAsk | null;
	/** Unix milliseconds. */
	expiresAt: number;
}

/** A file attached to /report, as Discord resolved it; checked by type and size. */
export interface ReportFile {
	contentType: string;
	name: string;
	size: number;
	/** Discord's CDN address; the server downloads it once. */
	url: string;
}

/** A report from the /report form. */
export interface ReportInput {
	discordUserId: string;
	files: ReportFile[];
	map: string | null;
	/** Their Discord name, for staff. */
	reporterName: string;
	server: string | null;
	/** The linked Steam account, or null: the ticket still opens. */
	steamId: string | null;
	text: string;
	when: string | null;
}

export type ReportResult =
	| {
			ok: true;
			map: string | null;
			number: number;
			/** Where the server and map came from when the player gave none. */
			placeFrom: "reporter" | "live" | "session" | null;
			server: string | null;
	  }
	| { ok: false; error: string };

export interface DiscordData {
	board(query: BoardQuery): Promise<BoardAnswer>;
	classStats(merc: Merc, classId: string): Promise<ClassLine | null>;
	/**
	 * Links the caller to the Steam account that pressed Link on their own open
	 * page, and uses the page up. False when the page is gone or that account
	 * is not the one that pressed Link.
	 */
	confirmLink(discordUserId: string, steamId: string): Promise<boolean>;
	/** Ends the caller's own open link page; nothing is linked. */
	declineLink(discordUserId: string): Promise<void>;
	/** The site Locker's equip rules: only owned (or free) items. */
	equip(
		steamId: string,
		slot: CosmeticSlot,
		itemId: string | null
	): Promise<EquipResult>;
	/** A merc Renown knows (signed in or played), with their name. */
	findMerc(steamId: string): Promise<Merc | null>;
	/** The Steam account linked to a Discord user, or null. */
	linkedSteamId(discordUserId: string): Promise<string | null>;
	live(): Promise<LiveServer[] | null>;
	locker(merc: Merc): Promise<LockerView | null>;
	ownLocker(steamId: string): Promise<OwnLocker | null>;
	/** The caller's own open link page, or null when they have none. */
	pendingLink(discordUserId: string): Promise<PendingLink | null>;
	playlists(): Promise<readonly PlaylistState[] | null>;
	profile(merc: Merc): Promise<MercProfile | null>;
	rank(merc: Merc): Promise<MercRank | null>;
	/** A Steam vanity name to its SteamID64, or null. */
	resolveVanity(name: string): Promise<string | null>;
	/** Opens a ticket for the caller (tickets on the server). */
	openTicket(input: ReportInput): Promise<ReportResult>;
	/** Keeps /report's files until the caller sends the form; answers its key. */
	saveReportDraft(discordUserId: string, files: ReportFile[]): Promise<string>;
	/** The caller's own kept files for a form, once; null when gone. */
	takeReportDraft(discordUserId: string, key: string): Promise<ReportFile[] | null>;
	/** Starts a link for the caller: a one-time page on the site. */
	startLink(caller: LinkCaller): Promise<LinkStart>;
	stats(merc: Merc): Promise<MercStats | null>;
	/** Removes the caller's link; false when there was none. */
	unlink(discordUserId: string): Promise<boolean>;
}
