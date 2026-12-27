#if defined _RENOWN_DATABASE_INCLUDED
    #endinput
#endif
#define _RENOWN_DATABASE_INCLUDED

// SourceMod keeps 29 characters of a cookie's name (clientprefs'
// MAX_NAME_LENGTH, 30 with the end) and gives a merc's saved values back by
// that cut name when they connect. A longer name saves, but its value never
// comes back, so every token was 0 again after a reconnect (#262). The token
// and spell shop names are made in buffers of this size: the cut name is the
// name, and the values saved under it load again.
#define RENOWN_COOKIE_NAME_SIZE 30

// The slot words in the weapon token names. "secondary" is too long: its four
// tiers were all cut to one name, so they get "sec" (#262).
char g_RenownTokenCookieSlots[3][] = { "primary", "sec", "melee" };

// The one cookie the four Secondary token tiers shared before #262. What it
// holds moves to the Freelance Secondary token when the merc connects.
Cookie g_CookieOldSecondaryTokens;

void CreateRenownCookies()
{
    for (int classIndex = 0; classIndex < 9; classIndex++)
    {
        for (int tier = 0; tier < RENOWN_TOKEN_TIER_COUNT; tier++)
        {
            char name[RENOWN_COOKIE_NAME_SIZE], description[96];
            FormatEx(name, sizeof(name), "renown_class_token_%s_%s", g_RenownClassKeys[classIndex], g_RenownTokenTierKeys[tier]);
            FormatEx(description, sizeof(description), "Permanent %s class token for %s", g_RenownTokenTierKeys[tier], g_RenownClassKeys[classIndex]);
            g_CookieClassTokens[classIndex][tier] = RegClientCookie(name, description, CookieAccess_Protected);
        }
    }
    for (int slot = 0; slot < 3; slot++)
    {
        for (int tier = 0; tier < RENOWN_TOKEN_TIER_COUNT; tier++)
        {
            char name[RENOWN_COOKIE_NAME_SIZE], description[96];
            FormatEx(name, sizeof(name), "renown_weapon_token_%s_%s", g_RenownTokenCookieSlots[slot], g_RenownTokenTierKeys[tier]);
            FormatEx(description, sizeof(description), "Permanent %s %s weapon token", g_RenownTokenTierKeys[tier], g_RenownSlotNames[slot]);
            g_CookieWeaponTokens[slot][tier] = RegClientCookie(name, description, CookieAccess_Protected);
        }
    }
    g_CookieOldSecondaryTokens = RegClientCookie("renown_weapon_token_secondary", "Secondary weapon tokens from before #262, every tier in one", CookieAccess_Protected);
    g_CookieCareerXp = RegClientCookie("renown_career_xp", "MvM credit XP earned over the career", CookieAccess_Protected);
    g_CookieSeasonXp = RegClientCookie("renown_season_xp", "MvM credit XP earned this season", CookieAccess_Protected);
    g_CookieTeamSupportXp = RegClientCookie("renown_team_support_xp", "Support XP from a teammate's MvM credit pickup", CookieAccess_Protected);
    g_CookieTeamSupportSeasonXp = RegClientCookie("renown_team_support_season_xp", "Support XP earned this season", CookieAccess_Protected);
    g_CookieSeasonNumber = RegClientCookie("renown_season_number", "The number of the season the season XP cookies count in", CookieAccess_Protected);
    g_CookieWeeklyBoostPeriod = RegClientCookie("renown_weekly_boost_period", "UTC weekly XP boost period", CookieAccess_Protected);
    g_CookieWeeklyBoostConsumed = RegClientCookie("renown_weekly_boost_consumed", "Weekly 2x XP bank consumed", CookieAccess_Protected);
    g_CookieWeeklyDailyStreak = RegClientCookie("renown_weekly_daily_streak", "Daily contracts completed this week", CookieAccess_Protected);
    g_CookieWeeklyBoostUnlocked = RegClientCookie("renown_weekly_boost_unlocked", "Whether the weekly 2x XP bank is unlocked", CookieAccess_Protected);
    g_CookieEquippedSpell = RegClientCookie("renown_equipped_spell", "The single equipped Renown spell", CookieAccess_Protected);
    // The old spell currency, never written now: the API turns it into
    // Australium bars once (bars.inc).
    g_CookieSpellShards = RegClientCookie("renown_spell_shards", "The old spell balance, turned into Australium bars once", CookieAccess_Protected);
    g_CookieBarsConverted = RegClientCookie("renown_bars_converted", "Whether the merc was told their old spell balance is now Australium bars", CookieAccess_Protected);
    static const char shopIds[RENOWN_MAX_SPELL_SHOP_ITEMS][] = { "fireball", "bats", "healing_aura", "meteor_shower", "teleport", "invisibility", "plague", "skeleton_horde", "golden_finish" };
    for (int item = 0; item < RENOWN_MAX_SPELL_SHOP_ITEMS; item++)
    {
        char cookieName[RENOWN_COOKIE_NAME_SIZE], description[96];
        FormatEx(cookieName, sizeof(cookieName), "renown_spell_shop_%s", shopIds[item]);
        FormatEx(description, sizeof(description), "Owned free spell shop imprint: %s", shopIds[item]);
        g_CookieSpellShopOwned[item] = RegClientCookie(cookieName, description, CookieAccess_Protected);
    }
    for (int slot = 0; slot < 3; slot++)
    {
        char cookieName[64], description[96];
        FormatEx(cookieName, sizeof(cookieName), "renown_weapon_spell_%s", g_RenownSlotNames[slot]);
        FormatEx(description, sizeof(description), "Active free spell imprint on %s", g_RenownSlotNames[slot]);
        g_CookieWeaponSpell[slot] = RegClientCookie(cookieName, description, CookieAccess_Protected);
    }
    for (int spell = 0; spell < RENOWN_MAX_SPELLS; spell++)
    {
        char cookieName[48], description[96];
        FormatEx(cookieName, sizeof(cookieName), "renown_spell_token_%d", spell);
        FormatEx(description, sizeof(description), "Renown spell token %d", spell);
        g_CookieSpellTokens[spell] = RegClientCookie(cookieName, description, CookieAccess_Protected);
    }
    // Class XP, class play time and season overtime (levels.inc).
    CreateRenownLevelCookies();
    CreateRenownXpShareCookies();
    CreateRenownPayoutCookie();
}

void ResetClientState(int client)
{
    if (client < 1 || client > MaxClients)
    {
        return;
    }
    for (RenownStat stat = Stat_Kills; stat < Stat_Count; stat++) g_Stats[client][stat] = 0;
    ResetRenownMvmStats(client);
    for (int contract = 0; contract < RENOWN_MAX_CONTRACTS; contract++)
    {
        g_ContractProgress[client][contract] = 0;
        g_ContractPeriod[client][contract] = 0;
        g_ContractCompleted[client][contract] = false;
        g_ContractShareBase[client][contract] = 0;
    }
    ResetRenownMasteryState(client);
    g_StateLoaded[client] = false;
    g_BotTier[client] = -1;
    g_BotBaseHealth[client] = 0;
    g_DefenderBot[client] = false;
    g_RespawnAtGrave[client] = false;
    g_GraveOrigins[client][0] = 0.0;
    g_GraveOrigins[client][1] = 0.0;
    g_GraveOrigins[client][2] = 0.0;
    g_SyncSequence[client] = 0;
    g_LastDamageTime[client] = GetGameTime();
    g_WeeklyBoostPeriod[client] = 0;
    g_WeeklyBoostConsumed[client] = 0;
}

void ConnectRenownDatabase()
{
    KeyValues config = new KeyValues("renown");
    config.SetString("driver", "sqlite");
    config.SetString("database", "renown");
    char error[256];
    g_Database = SQL_ConnectCustom(config, error, sizeof(error), true);
    delete config;
    if (g_Database == null)
    {
        LogError("Renown SQLite connection failed: %s", error);
        return;
    }
    SQL_FastQuery(g_Database, "PRAGMA journal_mode=WAL;");
    SQL_FastQuery(g_Database, "PRAGMA synchronous=NORMAL;");
    SQL_FastQuery(g_Database, "PRAGMA busy_timeout=2500;");
    SQL_FastQuery(g_Database, "CREATE TABLE IF NOT EXISTS player_stats (steam_id TEXT PRIMARY KEY, kills INTEGER NOT NULL DEFAULT 0, deaths INTEGER NOT NULL DEFAULT 0, assists INTEGER NOT NULL DEFAULT 0, damage INTEGER NOT NULL DEFAULT 0, healing INTEGER NOT NULL DEFAULT 0, buildings_built INTEGER NOT NULL DEFAULT 0, buildings_destroyed INTEGER NOT NULL DEFAULT 0, robots_killed INTEGER NOT NULL DEFAULT 0, giants_killed INTEGER NOT NULL DEFAULT 0, tanks_destroyed INTEGER NOT NULL DEFAULT 0, sentry_busters_destroyed INTEGER NOT NULL DEFAULT 0, credits_collected INTEGER NOT NULL DEFAULT 0, waves_cleared INTEGER NOT NULL DEFAULT 0, revives INTEGER NOT NULL DEFAULT 0, boss_damage INTEGER NOT NULL DEFAULT 0, bomb_resets INTEGER NOT NULL DEFAULT 0, headshots INTEGER NOT NULL DEFAULT 0, backstabs INTEGER NOT NULL DEFAULT 0, captures INTEGER NOT NULL DEFAULT 0, damage_taken INTEGER NOT NULL DEFAULT 0, time_played_seconds INTEGER NOT NULL DEFAULT 0, best_wave INTEGER NOT NULL DEFAULT 0, missions_completed INTEGER NOT NULL DEFAULT 0, ducks_earned INTEGER NOT NULL DEFAULT 0);");
    SQL_FastQuery(g_Database, "ALTER TABLE player_stats ADD COLUMN time_played_seconds INTEGER NOT NULL DEFAULT 0;");
    SQL_FastQuery(g_Database, "ALTER TABLE player_stats ADD COLUMN best_wave INTEGER NOT NULL DEFAULT 0;");
    SQL_FastQuery(g_Database, "ALTER TABLE player_stats ADD COLUMN missions_completed INTEGER NOT NULL DEFAULT 0;");
    SQL_FastQuery(g_Database, "ALTER TABLE player_stats ADD COLUMN ducks_earned INTEGER NOT NULL DEFAULT 0;");
    SQL_FastQuery(g_Database, "ALTER TABLE player_stats ADD COLUMN extractions INTEGER NOT NULL DEFAULT 0;");
    SQL_FastQuery(g_Database, "ALTER TABLE player_stats ADD COLUMN haul_banked INTEGER NOT NULL DEFAULT 0;");
    SQL_FastQuery(g_Database, "ALTER TABLE player_stats ADD COLUMN best_haul INTEGER NOT NULL DEFAULT 0;");
    SQL_FastQuery(g_Database, "ALTER TABLE player_stats ADD COLUMN halloween_bosses INTEGER NOT NULL DEFAULT 0;");
    SQL_FastQuery(g_Database, "ALTER TABLE player_stats ADD COLUMN bombs_deployed INTEGER NOT NULL DEFAULT 0;");
    SQL_FastQuery(g_Database, "ALTER TABLE player_stats ADD COLUMN defenders_destroyed INTEGER NOT NULL DEFAULT 0;");
    SQL_FastQuery(g_Database, "ALTER TABLE player_stats ADD COLUMN gauntlet_runs INTEGER NOT NULL DEFAULT 0;");
    SQL_FastQuery(g_Database, "ALTER TABLE player_stats ADD COLUMN gauntlet_best_depth INTEGER NOT NULL DEFAULT 0;");
    SQL_FastQuery(g_Database, "ALTER TABLE player_stats ADD COLUMN perks_picked INTEGER NOT NULL DEFAULT 0;");
    CreateRenownMvmStatsTable();
    SQL_FastQuery(g_Database, "CREATE TABLE IF NOT EXISTS contract_definitions (id TEXT PRIMARY KEY, display_name TEXT NOT NULL, cadence TEXT NOT NULL, mode TEXT NOT NULL, map TEXT NOT NULL, mission TEXT NOT NULL, event TEXT NOT NULL, actor_field TEXT NOT NULL, actor_type TEXT NOT NULL, amount_field TEXT NOT NULL, target INTEGER NOT NULL, reward_cosmetic TEXT NOT NULL DEFAULT '', filter_1_field TEXT NOT NULL DEFAULT '', filter_1_value TEXT NOT NULL DEFAULT '', filter_2_field TEXT NOT NULL DEFAULT '', filter_2_value TEXT NOT NULL DEFAULT '', filter_3_field TEXT NOT NULL DEFAULT '', filter_3_value TEXT NOT NULL DEFAULT '', filter_4_field TEXT NOT NULL DEFAULT '', filter_4_value TEXT NOT NULL DEFAULT '', updated_at INTEGER NOT NULL DEFAULT (strftime('%s','now')));");
    SQL_FastQuery(g_Database, "ALTER TABLE contract_definitions ADD COLUMN reward_cosmetic TEXT NOT NULL DEFAULT '';");
    SQL_FastQuery(g_Database, "ALTER TABLE contract_definitions ADD COLUMN parent TEXT NOT NULL DEFAULT '';");
    SQL_FastQuery(g_Database, "ALTER TABLE contract_definitions ADD COLUMN points INTEGER NOT NULL DEFAULT 1;");
    SQL_FastQuery(g_Database, "CREATE TABLE IF NOT EXISTS contract_progress (steam_id TEXT NOT NULL, contract_id TEXT NOT NULL, period_key INTEGER NOT NULL DEFAULT 0, progress INTEGER NOT NULL DEFAULT 0, completed INTEGER NOT NULL DEFAULT 0, updated_at INTEGER NOT NULL DEFAULT (strftime('%s','now')), PRIMARY KEY (steam_id, contract_id));");
    SQL_FastQuery(g_Database, "ALTER TABLE contract_progress ADD COLUMN period_key INTEGER NOT NULL DEFAULT 0;");
    SQL_FastQuery(g_Database, "CREATE TABLE IF NOT EXISTS player_tokens (steam_id TEXT NOT NULL, kind TEXT NOT NULL, identity TEXT NOT NULL, tier TEXT NOT NULL, quantity INTEGER NOT NULL DEFAULT 0, updated_at INTEGER NOT NULL DEFAULT (strftime('%s','now')), PRIMARY KEY (steam_id, kind, identity, tier));");
    SQL_FastQuery(g_Database, "CREATE TABLE IF NOT EXISTS drop_ledger (id INTEGER PRIMARY KEY AUTOINCREMENT, steam_id TEXT NOT NULL, kind TEXT NOT NULL, amount INTEGER NOT NULL, picked_at INTEGER NOT NULL DEFAULT (strftime('%s','now')));");
    SQL_FastQuery(g_Database, "CREATE TABLE IF NOT EXISTS leaderboard_runs (id INTEGER PRIMARY KEY AUTOINCREMENT, run_id TEXT NOT NULL DEFAULT '', steam_id TEXT NOT NULL, server_id TEXT NOT NULL, map TEXT NOT NULL, mode TEXT NOT NULL, mission_id TEXT NOT NULL, wave INTEGER NOT NULL, duration_seconds INTEGER NOT NULL, completed INTEGER NOT NULL, stars INTEGER NOT NULL DEFAULT 0, ducks_earned INTEGER NOT NULL DEFAULT 0, wave_stars TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL DEFAULT (strftime('%s','now')));");
    SQL_FastQuery(g_Database, "CREATE TABLE IF NOT EXISTS renown_spawn_locations (map TEXT NOT NULL, x INTEGER NOT NULL, y INTEGER NOT NULL, z INTEGER NOT NULL, updated_at INTEGER NOT NULL DEFAULT (strftime('%s','now')), PRIMARY KEY (map, x, y, z));");
    SQL_FastQuery(g_Database, "ALTER TABLE leaderboard_runs ADD COLUMN run_id TEXT NOT NULL DEFAULT '';");
    SQL_FastQuery(g_Database, "ALTER TABLE leaderboard_runs ADD COLUMN stars INTEGER NOT NULL DEFAULT 0;");
    SQL_FastQuery(g_Database, "ALTER TABLE leaderboard_runs ADD COLUMN ducks_earned INTEGER NOT NULL DEFAULT 0;");
    SQL_FastQuery(g_Database, "ALTER TABLE leaderboard_runs ADD COLUMN wave_stars TEXT NOT NULL DEFAULT '';");
    CreateRenownBarGrantTable();
    SQL_FastQuery(g_Database, "CREATE INDEX IF NOT EXISTS leaderboard_runs_wave_idx ON leaderboard_runs (map, mode, wave DESC);");
}

void LoadPlayerState(int client)
{
    // Not IsRenownPlayer: it runs as the merc joins, before they pick a team.
    if (!IsRenownMercInServer(client) || g_StateLoaded[client]) return;
    ResetClientState(client);
    g_StateLoaded[client] = true;
    MoveOldSecondaryTokens(client);
    if (g_Database == null) return;
    char steamId[32], escapedSteamId[64], query[4096];
    if (!GetClientAuthId(client, AuthId_SteamID64, steamId, sizeof(steamId), true)) { g_StateLoaded[client] = false; return; }
    SQL_EscapeString(g_Database, steamId, escapedSteamId, sizeof(escapedSteamId));
    FormatEx(query, sizeof(query), "SELECT kills, deaths, assists, damage, healing, buildings_built, buildings_destroyed, robots_killed, giants_killed, tanks_destroyed, sentry_busters_destroyed, credits_collected, waves_cleared, revives, boss_damage, bomb_resets, headshots, backstabs, captures, damage_taken, time_played_seconds, best_wave, missions_completed, ducks_earned, extractions, haul_banked, best_haul, halloween_bosses, bombs_deployed, defenders_destroyed, gauntlet_runs, gauntlet_best_depth, perks_picked FROM player_stats WHERE steam_id = '%s';", escapedSteamId);
    DBResultSet result = SQL_Query(g_Database, query);
    if (result != null)
    {
        if (SQL_FetchRow(result)) for (RenownStat stat = Stat_Kills; stat < Stat_Count; stat++) g_Stats[client][stat] = SQL_FetchInt(result, view_as<int>(stat));
        delete result;
    }
    LoadRenownMvmStats(client, escapedSteamId);
    FormatEx(query, sizeof(query), "SELECT contract_id, period_key, progress, completed FROM contract_progress WHERE steam_id = '%s';", escapedSteamId);
    result = SQL_Query(g_Database, query);
    if (result != null)
    {
        while (SQL_FetchRow(result))
        {
            char id[RENOWN_CONTRACT_ID_LENGTH];
            SQL_FetchString(result, 0, id, sizeof(id));
            int contract = FindContractIndex(id);
            // Before the API names the season, season progress loads as
            // stored; the season check runs once the season is known.
            if (contract != -1 && (SQL_FetchInt(result, 1) == GetContractPeriod(contract) || IsSeasonPeriodPending(contract)))
            {
                g_ContractPeriod[client][contract] = SQL_FetchInt(result, 1);
                g_ContractProgress[client][contract] = SQL_FetchInt(result, 2);
                g_ContractShareBase[client][contract] = g_ContractProgress[client][contract];
                g_ContractCompleted[client][contract] = SQL_FetchInt(result, 3) == 1;
            }
        }
        delete result;
    }
    g_WeeklyBoostPeriod[client] = GetCookieInt(client, g_CookieWeeklyBoostPeriod);
    g_WeeklyBoostConsumed[client] = GetCookieInt(client, g_CookieWeeklyBoostConsumed);
    EnsureWeeklyBoostPeriod(client);
    EnsureRenownPlayerSeason(client);
    // Bar grants from before they left (bars_queue.inc).
    LoadRenownBarGrants(client, steamId);
#if defined _ripext_included_
    SendRenownBarGrants(client);
    // The bar balance and owned spells at once, not at the next sync.
    RequestRenownPlayerConfig(client);
#endif
}

// The season's name as the API's server config gives it ("label", the one
// the site shows), or empty while the API has not named it.
char g_RenownSeasonLabel[64];

// Starts a merc's season XP over when the season they earned it in has
// ended. Season contracts start over on their own through their period.
void EnsureRenownPlayerSeason(int client)
{
    if (!g_RenownSeasonKnown || !IsRenownPlayer(client) || !g_StateLoaded[client] || !AreClientCookiesCached(client))
    {
        return;
    }
    int playerSeason = GetCookieInt(client, g_CookieSeasonNumber);
    if (playerSeason == g_RenownSeasonNumber)
    {
        return;
    }
    // With the old season's XP from other servers, which stops counting here.
    bool hadSeasonXp = GetRenownSeasonXp(client) > 0;
    SetCookieInt(client, g_CookieSeasonXp, 0);
    // Season stars start over with the season XP (levels.inc).
    ResetRenownSeasonOvertimeXp(client);
    SetCookieInt(client, g_CookieTeamSupportSeasonXp, 0);
    SetCookieInt(client, g_CookieSeasonNumber, g_RenownSeasonNumber);
    for (int contract = 0; contract < g_ContractCount; contract++)
    {
        EnsureContractPeriod(client, contract);
    }
    if (hadSeasonXp)
    {
        char line[192];
        FormatRenownSeasonStarted(g_RenownSeasonLabel, line, sizeof(line));
        RenownChat(client, line);
    }
}

void ApplyRenownSeasonLabel(const char[] label)
{
    strcopy(g_RenownSeasonLabel, sizeof(g_RenownSeasonLabel), label);
}

void GetRenownSeasonLabel(char[] label, int maxlen)
{
    strcopy(label, maxlen, g_RenownSeasonLabel);
}

// The chat line, as a chat format, for a merc whose season XP started over.
// Without a name from the API it names no season.
void FormatRenownSeasonStarted(const char[] label, char[] line, int maxlen)
{
    if (label[0] == '\0')
    {
        strcopy(line, maxlen, "A new season is live, season levels start fresh");
        return;
    }
    char name[96];
    strcopy(name, sizeof(name), label);
    ReplaceString(name, sizeof(name), "%", "%%");
    FormatEx(line, maxlen, "{value}%s{reset} is live, season levels start fresh", name);
}

// The API named the season in force. A new number starts every merc on this
// server into it.
void ApplyRenownSeasonNumber(int seasonNumber)
{
    if (seasonNumber < 0)
    {
        return;
    }
    bool changed = !g_RenownSeasonKnown || g_RenownSeasonNumber != seasonNumber;
    g_RenownSeasonNumber = seasonNumber;
    g_RenownSeasonKnown = true;
    if (!changed)
    {
        return;
    }
    for (int client = 1; client <= MaxClients; client++)
    {
        if (!IsClientInGame(client) || !IsRenownPlayer(client) || !g_StateLoaded[client])
        {
            continue;
        }
        EnsureRenownPlayerSeason(client);
        // Season contracts loaded before the season was known.
        for (int contract = 0; contract < g_ContractCount; contract++)
        {
            EnsureContractPeriod(client, contract);
        }
    }
}

void SavePlayerState(int client)
{
    // Nothing earned with sv_cheats on is kept (cheats_guard.inc).
    if (g_Database == null || !IsRenownPlayer(client) || !g_StateLoaded[client] || IsRenownProgressPaused(client)) return;
    char steamId[32], escapedSteamId[64], query[4096];
    if (!GetClientAuthId(client, AuthId_SteamID64, steamId, sizeof(steamId), true)) return;
    SQL_EscapeString(g_Database, steamId, escapedSteamId, sizeof(escapedSteamId));
    // One transaction for every row: a commit per contract row took 70 to
    // 100 ms per save on a test PC, and contracts save inside game events.
    SQL_FastQuery(g_Database, "BEGIN;");
    FormatEx(query, sizeof(query), "INSERT OR REPLACE INTO player_stats (steam_id, kills, deaths, assists, damage, healing, buildings_built, buildings_destroyed, robots_killed, giants_killed, tanks_destroyed, sentry_busters_destroyed, credits_collected, waves_cleared, revives, boss_damage, bomb_resets, headshots, backstabs, captures, damage_taken, time_played_seconds, best_wave, missions_completed, ducks_earned, extractions, haul_banked, best_haul, halloween_bosses, bombs_deployed, defenders_destroyed, gauntlet_runs, gauntlet_best_depth, perks_picked) VALUES ('%s', %d, %d, %d, %d, %d, %d, %d, %d, %d, %d, %d, %d, %d, %d, %d, %d, %d, %d, %d, %d, %d, %d, %d, %d, %d, %d, %d, %d, %d, %d, %d, %d, %d);", escapedSteamId, g_Stats[client][Stat_Kills], g_Stats[client][Stat_Deaths], g_Stats[client][Stat_Assists], g_Stats[client][Stat_Damage], g_Stats[client][Stat_Healing], g_Stats[client][Stat_BuildingsBuilt], g_Stats[client][Stat_BuildingsDestroyed], g_Stats[client][Stat_RobotsKilled], g_Stats[client][Stat_GiantsKilled], g_Stats[client][Stat_TanksDestroyed], g_Stats[client][Stat_SentryBustersDestroyed], g_Stats[client][Stat_CreditsCollected], g_Stats[client][Stat_WavesCleared], g_Stats[client][Stat_Revives], g_Stats[client][Stat_BossDamage], g_Stats[client][Stat_BombResets], g_Stats[client][Stat_Headshots], g_Stats[client][Stat_Backstabs], g_Stats[client][Stat_Captures], g_Stats[client][Stat_DamageTaken], g_Stats[client][Stat_TimePlayedSeconds], g_Stats[client][Stat_BestWave], g_Stats[client][Stat_MissionsCompleted], g_Stats[client][Stat_DucksEarned], g_Stats[client][Stat_Extractions], g_Stats[client][Stat_HaulBanked], g_Stats[client][Stat_BestHaul], g_Stats[client][Stat_HalloweenBosses], g_Stats[client][Stat_BombsDeployed], g_Stats[client][Stat_DefendersDestroyed], g_Stats[client][Stat_GauntletRuns], g_Stats[client][Stat_GauntletBestDepth], g_Stats[client][Stat_PerksPicked]);
    SQL_FastQuery(g_Database, query);
    SaveRenownMvmStats(client, escapedSteamId);
    for (int contract = 0; contract < g_ContractCount; contract++)
    {
        EnsureContractPeriod(client, contract);
        char escapedId[RENOWN_CONTRACT_ID_LENGTH * 2 + 1];
        SQL_EscapeString(g_Database, g_ContractIds[contract], escapedId, sizeof(escapedId));
        // The period the progress was counted in: the same as the current one,
        // except for season progress kept as stored until the season is known.
        FormatEx(query, sizeof(query), "INSERT OR REPLACE INTO contract_progress (steam_id, contract_id, period_key, progress, completed, updated_at) VALUES ('%s', '%s', %d, %d, %d, strftime('%%s','now'));", escapedSteamId, escapedId, g_ContractPeriod[client][contract], g_ContractProgress[client][contract], g_ContractCompleted[client][contract] ? 1 : 0);
        SQL_FastQuery(g_Database, query);
    }
    SQL_FastQuery(g_Database, "COMMIT;");
    SetCookieInt(client, g_CookieWeeklyBoostPeriod, g_WeeklyBoostPeriod[client]);
    SetCookieInt(client, g_CookieWeeklyBoostConsumed, g_WeeklyBoostConsumed[client]);
}

int GetCookieInt(int client, Cookie cookie)
{
    char value[32];
    GetClientCookie(client, cookie, value, sizeof(value));
    if (value[0] == '\0') return 0;
    int parsed = StringToInt(value);
    return parsed < 0 ? 0 : parsed;
}

void SetCookieInt(int client, Cookie cookie, int value)
{
    char serialized[32];
    IntToString(value < 0 ? 0 : value, serialized, sizeof(serialized));
    SetClientCookie(client, cookie, serialized);
}

void AddCookieInt(int client, Cookie cookie, int amount)
{
    int next = SaturatingAdd(GetCookieInt(client, cookie), amount);
    SetCookieInt(client, cookie, next);
}

// Secondary tokens saved before #262 sit in one cookie for all four tiers.
// Nearly all of them were Freelance drops, so they become Freelance ones,
// once: the old cookie is 0 after.
void MoveOldSecondaryTokens(int client)
{
    if (!AreClientCookiesCached(client)) return;
    int held = GetCookieInt(client, g_CookieOldSecondaryTokens);
    if (held <= 0) return;
    AddCookieInt(client, g_CookieWeaponTokens[1][TokenTier_Freelance], held);
    SetCookieInt(client, g_CookieOldSecondaryTokens, 0);
}

void FlushAllPlayers()
{
    for (int client = 1; client <= MaxClients; client++)
    {
        if (IsRenownPlayer(client) && g_StateLoaded[client])
        {
            SavePlayerState(client);
            SyncPlayer(client);
        }
    }
}

#include "renown/cookie_names_tests.inc"
