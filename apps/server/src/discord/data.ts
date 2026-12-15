import { COSMETIC_CATALOG } from "@renown/game-data";
import type { DiscordData } from "discord/data";
import { readBoard, readLive, readPlaylists } from "discord/source-boards";
import {
	readClassLine,
	readMerc,
	readProfile,
	readRank,
	readStats,
	type StandingReader,
} from "discord/source-mercs";
import type { ApiReader } from "discord/source-read";
import { resolveSteamVanity } from "discord/steam-vanity";
import type { Db } from "mongodb";

import { readWallet } from "../bar-store";
import {
	equipCosmetic,
	lookOf,
	ownedOf,
	readCosmeticsMe,
} from "../cosmetics-store";
import { syncMembersSoon } from "../link-sync";
import { LIVE_KEEP_MS } from "../routes/live";
import { newLinkCode } from "./link-code";
import {
	confirmLinkCode,
	dropLinkCode,
	linkedSteamIdOf,
	openLinkCodeOf,
	removeDiscordLink,
	saveLinkCode,
} from "./link-store";
import { reportPort } from "./report-port";
import { readStanding } from "./standing";

// The bot's real data port: public reads go through the API's own public
// routes in process (the same answers the site shows, behind the same data
// gate), and the rest reads the database the way those routes do. The bot's
// handlers and their fake are in apps/discord.

const LIVE_MATCHES = "renown_live_matches";
const TRAILING_SLASHES = /\/+$/;
/** The items play earns: a locker shows these, never what a merc bought. */
const EARNED_IDS = new Set(
	COSMETIC_CATALOG.filter((item) => item.source.kind === "earned").map(
		(item) => item.id
	)
);

export interface DiscordDataSource {
	/** One request to this API's own public routes, in process. */
	api: ApiReader;
	/** The API's own secret: link codes are signed with a key derived from it. */
	linkSecret: string;
	now: () => number;
	/** Runs a database query; rejects when the database cannot answer. */
	run: <A>(query: (db: Db) => Promise<A>) => Promise<A>;
	/** The season the season board holds, or null when it keeps every season. */
	seasonNumber: number | null;
	/** The site, such as https://renown.tf: the link page is on it. */
	siteUrl: string;
	steamApiKey: string | undefined;
}

/** The wave each live server is on, from the matches reported lately. */
async function liveWaves(db: Db, now: number): Promise<Map<string, number>> {
	const matches = await db
		.collection<{ _id: string; wave?: unknown }>(LIVE_MATCHES)
		.find({ syncedAt: { $gte: new Date(now - LIVE_KEEP_MS) } })
		.toArray();
	return new Map(
		matches.flatMap((match) =>
			typeof match.wave === "number" ? [[match._id, match.wave] as const] : []
		)
	);
}

/** The link page for a code: the code rides in the fragment, never in a log. */
export function linkPageUrl(siteUrl: string, code: string): string {
	return `${siteUrl.replace(TRAILING_SLASHES, "")}/account/discord#${code}`;
}

export function discordData(source: DiscordDataSource): DiscordData {
	const { api, run } = source;
	const standingOf: StandingReader = (steamId) =>
		run((db) => readStanding(db, steamId, source.seasonNumber));
	return {
		board: (query) => readBoard(api, query),
		classStats: (merc, classId) => readClassLine(api, merc, classId),
		async confirmLink(discordUserId, steamId) {
			const taken = await run(async (db) => {
				const link = await confirmLinkCode(
					db,
					discordUserId,
					steamId,
					source.now()
				);
				if (link !== null) {
					// The new link's roles and boost (discord/member-sync.ts).
					syncMembersSoon(db, { discordUserId });
				}
				return link;
			});
			return taken !== null;
		},
		declineLink: (discordUserId) =>
			run((db) => dropLinkCode(db, discordUserId)),
		async equip(steamId, slot, itemId) {
			const now = new Date(source.now());
			const refusal = await run((db) =>
				equipCosmetic(db, steamId, slot, itemId, now)
			);
			return refusal ? { error: refusal.error, ok: false } : { ok: true };
		},
		findMerc: (steamId) => readMerc(standingOf, steamId),
		linkedSteamId: (discordUserId) =>
			run((db) => linkedSteamIdOf(db, discordUserId)),
		async live() {
			const waves = await run((db) => liveWaves(db, source.now()));
			return await readLive(api, waves);
		},
		async locker(merc) {
			const wallet = await run((db) => readWallet(db, merc.steamId));
			return {
				...merc,
				// Earned only: what a merc bought stays private, as on the site.
				earned: ownedOf(wallet).filter((id) => EARNED_IDS.has(id)),
				equipped: lookOf(wallet),
			};
		},
		async ownLocker(steamId) {
			// As the site's Locker reads it: titles earned since are granted first.
			const me = await run((db) =>
				readCosmeticsMe(db, steamId, new Date(source.now()))
			);
			return { bars: me.bars, equipped: me.equipped, owned: [...me.owned] };
		},
		async pendingLink(discordUserId) {
			const code = await run((db) =>
				openLinkCodeOf(db, discordUserId, source.now())
			);
			if (!code) {
				return null;
			}
			return {
				asked: code.askedBy
					? {
							name: code.askedName ?? "Steam account",
							steamId: code.askedBy,
						}
					: null,
				expiresAt: code.expiresAt.getTime(),
			};
		},
		...reportPort(source),
		playlists: () => readPlaylists(api),
		profile: (merc) => readProfile(api, standingOf, merc),
		rank: (merc) => readRank(api, standingOf, merc),
		resolveVanity: (name) =>
			resolveSteamVanity(name, source.steamApiKey, source.now()),
		async startLink(caller) {
			const { code, id } = newLinkCode(source.linkSecret);
			const expiresAt = await run((db) =>
				saveLinkCode(db, id, caller, source.now())
			);
			return {
				expiresAt: expiresAt.getTime(),
				url: linkPageUrl(source.siteUrl, code),
			};
		},
		stats: (merc) => readStats(api, merc),
		unlink: (discordUserId) =>
			run(async (db) => {
				const removed = await removeDiscordLink(db, discordUserId);
				syncMembersSoon(db, { discordUserId });
				return removed;
			}),
	};
}
