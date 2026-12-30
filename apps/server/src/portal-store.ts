import { env } from "@renown/env/server";
import type {
	PortalBootstrap,
	PortalPersonal,
	ProfileSnapshot,
} from "@renown/game-data";
import {
	DEFAULT_PROFILE,
	DEFAULT_PROGRESSION,
	DEFAULT_STATS,
	getPortalSnapshot,
	withoutContractProgress,
	workshopMapsMadeBy,
} from "@renown/game-data";
import { Clock, Effect } from "effect";

import { readActivityServers } from "./activity-store";
import { readWallet } from "./bar-store";
import { readRenownConfig } from "./config-store";
import {
	playerProgressionFromProgress,
	playerStatsFromProgress,
	profileFromProgress,
	type StoredSpellLoadout,
} from "./domain";
import { readLeaderboardEntries, seasonBoardNumber } from "./leaderboard-store";
import { readOwnProgress, xpSeason } from "./own-progress";
import { playIsOpen, withoutConnectAddress } from "./play-gate";
import { readRecentRuns } from "./progress-reads";
import { Database } from "./services/database";
import type { ConvertedWallet } from "./shard-conversion";
import { walletSpellItems } from "./spell-bars";
import { withSeasonHolidayContracts } from "./smissmas-store";
import { findSteamIdForUser } from "./steam-account";
import { seasonInForce } from "./tunables-store";

// The portal's two payloads: the public one every visitor shares and the
// signed-in player's own part.

export interface StoredProfile {
	_id: string;
	badges?: string[];
	ownedSpellItems?: string[];
	statDisplays?: ProfileSnapshot["statDisplays"];
}

/**
 * The public portal payload: rotation, live servers, leaderboards and recent
 * matches. It reads no session, so one copy serves every visitor.
 */
export const buildPortalBootstrap = Effect.gen(function* () {
	// The config first: the season board needs the season in force.
	const config = yield* readRenownConfig;
	const now = new Date(yield* Clock.currentTimeMillis);
	const seasonNumber = seasonBoardNumber(config, now);
	const { activity, career, mission, recentRuns, season, wave } =
		yield* Effect.all(
			{
				activity: readActivityServers,
				career: readLeaderboardEntries("career"),
				mission: readLeaderboardEntries("mission"),
				recentRuns: readRecentRuns(12),
				season: readLeaderboardEntries("season", {}, seasonNumber),
				wave: readLeaderboardEntries("wave"),
			},
			{ concurrency: "unbounded" }
		);
	const base = {
		// The season board carries the Smissmas contracts while it snows. One
		// copy serves every visitor, so no contract has a progress field.
		...withoutContractProgress(
			withSeasonHolidayContracts(getPortalSnapshot(now, config), config, now)
		),
		webSpellPurchases: env.RENOWN_WEB_SPELL_PURCHASES === "on",
	};
	const bootstrap: PortalBootstrap = {
		generatedAt: now.toISOString(),
		snapshot: {
			...base,
			// One copy serves every visitor, so before the servers open it
			// carries no address to join by.
			activity: playIsOpen() ? activity : withoutConnectAddress(activity),
			leaderboards: { career, mission, season, wave },
			recentRuns: recentRuns.length > 0 ? recentRuns : base.recentRuns,
		},
	};
	return bootstrap;
});

/** The signed-in player's own profile, stats and progression. */
export const readPortalPersonal = Effect.fn("readPortalPersonal")(function* (
	userId: string,
	userName: string
) {
	const database = yield* Database;
	const steamId = yield* findSteamIdForUser(userId);
	const nowMs = yield* Clock.currentTimeMillis;
	const config = yield* readRenownConfig;
	const [latest, stored, loadout, wallet] = yield* Effect.all(
		[
			steamId
				? readOwnProgress(steamId, config, nowMs).pipe(
						Effect.orElseSucceed(() => undefined)
					)
				: Effect.succeed(undefined),
			database
				.run((db) =>
					db
						.collection<StoredProfile>("renown_profiles")
						.findOne({ _id: userId })
				)
				.pipe(Effect.orElseSucceed(() => null)),
			steamId
				? database
						.run((db) =>
							db
								.collection<StoredSpellLoadout>("renown_spell_loadouts")
								.findOne({ _id: steamId })
						)
						.pipe(Effect.orElseSucceed(() => null))
				: Effect.succeed(null),
			steamId
				? database
						.run(
							async (db) =>
								(await readWallet(db, steamId)) as ConvertedWallet | null
						)
						.pipe(Effect.orElseSucceed(() => null))
				: Effect.succeed(null),
		],
		{ concurrency: "unbounded" }
	);
	const profile = profileFromProgress(latest, userName, DEFAULT_PROFILE, nowMs);
	const season = seasonInForce(config, new Date(nowMs));
	// With Admin's season reset of XP off, every season's XP counts.
	const countedSeason =
		xpSeason(config, new Date(nowMs)) ?? latest?.seasonNumber ?? season.number;
	const madeMaps = steamId ? workshopMapsMadeBy(steamId) : [];
	const personal: PortalPersonal = {
		defaultStats: latest ? playerStatsFromProgress(latest) : DEFAULT_STATS,
		profile: {
			...profile,
			badges: stored?.badges ?? profile.badges,
			...(madeMaps.length > 0 ? { madeMaps } : {}),
			// Imprints bought with Australium bars (spell-bars.ts), and those
			// an older site record lists.
			ownedSpellItems: [
				...new Set([
					...walletSpellItems(wallet, "imprint"),
					...(loadout?.ownedSpellItems ??
						stored?.ownedSpellItems ??
						profile.ownedSpellItems),
				]),
			],
			statDisplays: stored?.statDisplays ?? profile.statDisplays,
		},
		progression: latest
			? playerProgressionFromProgress(latest, season.passLevels, countedSeason)
			: DEFAULT_PROGRESSION,
	};
	return personal;
});
