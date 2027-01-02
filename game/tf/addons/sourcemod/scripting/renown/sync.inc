#if defined _RENOWN_SYNC_INCLUDED
    #endinput
#endif
#define _RENOWN_SYNC_INCLUDED

// Each merc's progress to the API: every 2 minutes, when they finish a
// contract, at the end of a run and when they leave. The payload parts are in
// sync_payload.inc; the answer is handed to each feature that reads its part
// of it.

// Steam may vouch for a merc only after they are in the server, and their
// saved state cannot load before that: it loads as soon as Steam does, not
// two minutes later in the sync below.
void RetryRenownPlayerState(int client)
{
    if (IsClientInGame(client) && AreClientCookiesCached(client))
    {
        LoadPlayerState(client);
    }
}

// In the server and vouched for by Steam: the last moment a joining merc's
// saved state can still be missing.
public void OnClientPostAdminCheck(int client)
{
    TraceRenownPlayerJoin(client);
    RetryRenownPlayerState(client);
    // The website shows them in the match at once (live_presence.inc).
    RequestRenownLiveSoon();
}

#include "renown/sync_day_end.inc"

#include "renown/one_per_tick.inc"

// One merc a tick: each sync builds and sends a whole report.
public Action Timer_RenownSync(Handle timer)
{
    for (int client = 1; client <= MaxClients; client++)
    {
        if (IsRenownPlayer(client))
        {
            QueueRenownMercSync(GetClientUserId(client));
        }
    }
    // Everybody once more just before 00:00 UTC (sync_day_end.inc).
    StartRenownDayEndTimer(GetTime());
    RequestServerContractConfig();
    // Each merc's equipped title and paint again (cosmetics.inc).
    RefreshRenownCosmetics();
    // Robot counts the API has not answered for yet, and new ones.
    SendAllRenownRobotReports();
#if defined _ripext_included_
    // Bar grants the API was too busy for (bars.inc).
    SendAllRenownBarGrants();
#endif
    return Plugin_Continue;
}

// One merc's part of the periodic sync.
void SyncRenownMercOnTime(int client)
{
    // A merc whose saved state did not load as they joined loads it now,
    // so their play is still saved and synced.
    if (IsRenownPlayer(client) && !g_StateLoaded[client] && AreClientCookiesCached(client))
    {
        LoadPlayerState(client);
    }
    if (IsRenownPlayer(client) && g_StateLoaded[client])
    {
        TellRenownProgressPaused(client);
        // Weapon ranks named while they were away (weapons_kept.inc).
        PayRenownWeaponStrikesOf(client);
        SavePlayerState(client);
        SyncPlayer(client);
#if defined _ripext_included_
        RequestRenownPlayerConfig(client);
#endif
    }
}

// The next sync sequence of this merc. The API keeps the highest one it has
// counted per game server and merc and turns lower ones away as stale, and the
// counter starts again on every join, map change and plugin reload. So it is
// one more than the last and never behind the clock: the first sync of a new
// session is still above every sync of the sessions before it.
int NextRenownSyncSequence(int client)
{
    int next = g_SyncSequence[client] + 1;
    int now = GetTime();
    if (now > next)
    {
        next = now;
    }
    g_SyncSequence[client] = next;
    return next;
}

// Whether a merc has sent no sync in this run yet.
stock bool RenownNeedsRunStartSync(const char[] syncedRunId, const char[] runId)
{
    return runId[0] != '\0' && !StrEqual(syncedRunId, runId);
}

// One sync per merc before they earn anything in a run. The API counts an
// order on one map or mission only between two syncs from there, so without it
// all they did before the next 2-minute sync would be lost to those orders
// (countSync in contract-rotation-sync.ts).
void SyncRenownRunStart(int client)
{
    if (RenownNeedsRunStartSync(g_SyncedRunId[client], g_RunId))
    {
        SyncPlayer(client);
    }
}

void SyncPlayer(int client)
{
    // Nothing earned with sv_cheats on goes to the API (cheats_guard.inc).
    if (!IsRenownPlayer(client) || !g_StateLoaded[client] || IsRenownProgressPaused(client))
    {
        return;
    }
    char url[256], token[256], serverId[64], steamId[32], map[PLATFORM_MAX_PATH];
    if (!GetRenownServerEndpoint("/server-sync", url, sizeof(url), token, sizeof(token), serverId, sizeof(serverId)) || !GetClientAuthId(client, AuthId_SteamID64, steamId, sizeof(steamId), true))
    {
        return;
    }
    GetRenownMapName(map, sizeof(map));
    strcopy(g_SyncedRunId[client], sizeof(g_SyncedRunId[]), g_RunId);

#if defined _ripext_included_
    JSONObject payload = new JSONObject();
    payload.SetString("serverId", serverId);
    payload.SetString("steamId", steamId);
    payload.SetString("map", map);
    payload.SetString("mode", GetModeName());
    payload.SetString("syncedAt", GetIsoTimestamp());
    // The class the merc is on, for their model in the squad lineup of the
    // website's party and lobby. Left out while they have none.
    char syncClassId[16];
    bool hasSyncClass = GetRenownClassId(client, syncClassId, sizeof(syncClassId));
    if (hasSyncClass)
    {
        payload.SetString("playerClass", syncClassId);
    }
    // The API keeps Blitz runs (which start at a late wave) off the full-run
    // leaderboards, so it needs to know which playlist the run belongs to.
    char syncPlaylistId[32];
    if (GetConfiguredRenownPlaylistId(syncPlaylistId, sizeof(syncPlaylistId)))
    {
        payload.SetString("playlistId", syncPlaylistId);
    }
    payload.SetInt("sequence", NextRenownSyncSequence(client));
    // The season the season XP below counts in, once the API has named it.
    if (g_RenownSeasonKnown)
    {
        payload.SetInt("seasonNumber", g_RenownSeasonNumber);
    }
    AddRenownXpSync(client, payload);
    // XP and play time per class and season overtime, optional for the API
    // (levels.inc).
    AddRenownLevelsSync(client, payload);
    AddRenownStatsSync(client, payload);
    AddRenownInventorySync(client, payload);
    // The TF2 items the merc wears, for the website's Loadout when their
    // Steam backpack is private (tf_loadout.inc).
    AddRenownTfLoadout(client, payload);
    g_RenownSyncNumber[client]++;
    AddRenownContractsSync(client, payload);
    AddRenownRunSync(client, payload, syncClassId);
    // The robot heads of a run that ended, until the API banks them
    // (heads_sack.inc).
    AddRenownHeadsSync(client, payload);
    // What the merc earned in surge events, for the API to pay (surges.inc).
    AddRenownSurgeSync(client, payload);

    PostRenownSync(client, NewRenownServerRequest(url, token), payload);
#else
    // Install REST in Pawn (sm-ripext) to enable JSON sync. SQLite remains
    // authoritative and safe when the extension is intentionally absent.
#endif
}

#if defined _ripext_included_
public void OnRenownSyncResponse(HTTPResponse response, any caller)
{
    // A last report goes again through an API restart (sync_again.inc).
    if (AnswerRenownSyncAgain(response, caller))
    {
        return;
    }
    int client = GetRenownSyncCallerClient(caller);
    if (!IsRenownHttpSuccess(response))
    {
        LogError("Renown backend sync failed with HTTP status %d", response.Status);
        // The TF2 items it carried go with the next sync (tf_loadout.inc).
        ForgetRenownTfLoadoutSent(client);
        ForgetRenownClassStatsTaken();
        ForgetRenownCanteenKindsTaken();
        // Its sack of robot heads must not hold up the next ones
        // (heads_sack.inc).
        HoldRenownRefusedHeadSack(client, response.Status);
        return;
    }
    // Whether this API takes the class stats (class_stats.inc) and the kinds
    // of canteens (canteens.inc).
    ReadRenownClassStatsTaken(response);
    ReadRenownCanteenKindsTaken(response);
    if (client >= 1 && client <= MaxClients)
    {
        // XP from the merc's other servers, before anything below pays XP, so
        // a level-up is judged on the whole total (xp_share.inc).
        ApplyRenownXpShare(client, response);
        // An answer sent again is paid once (sync_payout_ids.inc).
        bool pays = TakeRenownPayouts(client, response, caller);
        if (pays)
        {
            AnnounceRenownAchievements(client, response);
            AnnounceRenownMastery(client, response);
            AnnounceRenownCollector(client, response);
        }
        else
        {
            ReadRenownMasteryHeld(client, response);
        }
        ApplyRenownRotationNews(client, response);
        // Counts the merc's other servers are ahead on (contracts_share.inc).
        ApplyRenownContractShare(client, response);
        if (pays)
        {
            PayRenownRecruitDrive(client, response);
            PayRenownServiceBadges(client, response);
            PayRenownTokenGrants(client, response);
        }
        ApplyRenownDutyNews(client, response);
        ApplyRenownHonorNews(client, response);
        ApplyRenownBirthdayNews(client, response, caller);
        // After the double XP this answer tells of, which counts for contracts.
        // A merc who just joined has it from here only.
        if (pays)
        {
            PayRenownContractXp(client, response);
        }
        // Surge totals the API now has for good (surges_claims.inc).
        AcknowledgeRenownSurgeClaims(client, response, caller);
        AnnounceRenownSeasonPass(client, response);
        // What waits unread on renown.tf, once per join (notifications.inc).
        AnnounceRenownUnreadNotifications(client, response);
        // Prestige, season stars, class and weapon milestones (levels.inc).
        if (pays)
        {
            AnnounceRenownLevels(client, response);
        }
        // The API banked the merc's robot heads (heads_sack.inc).
        AcknowledgeRenownHeadSack(client, response);
        // Finished contracts the API now has (contracts_done.inc).
        AcknowledgeRenownOwedContracts(client, response, caller);
        // A part the API could not finish goes again soon.
        RetryRenownSync(client, response);
    }
}
#endif
