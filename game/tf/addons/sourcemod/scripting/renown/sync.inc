#if defined _RENOWN_SYNC_INCLUDED
    #endinput
#endif
#define _RENOWN_SYNC_INCLUDED

public Action Timer_RenownHeartbeat(Handle timer)
{
    SyncRenownServerHeartbeat();
    return Plugin_Continue;
}

void SyncRenownServerHeartbeat()
{
#if defined _ripext_included_
    char url[256], token[256], serverId[64], publicAddress[128], map[PLATFORM_MAX_PATH];
    GetConVarString(g_CvarSyncUrl, url, sizeof(url));
    GetConVarString(g_CvarSyncToken, token, sizeof(token));
    GetConVarString(g_CvarServerId, serverId, sizeof(serverId));
    GetConVarString(g_CvarPublicAddress, publicAddress, sizeof(publicAddress));
    GetRenownMapName(map, sizeof(map));
    if (url[0] == '\0' || token[0] == '\0' || serverId[0] == '\0')
    {
        return;
    }

    ReplaceString(url, sizeof(url), "/server-sync", "/server-heartbeat", false);
    int players;
    for (int client = 1; client <= MaxClients; client++)
    {
        if (IsClientInGame(client) && !IsFakeClient(client) && GetClientTeam(client) >= 2)
        {
            players++;
        }
    }

    char mission[RENOWN_MAX_RUN_MISSION];
    strcopy(mission, sizeof(mission), g_CurrentMission);
    char mode[24];
    strcopy(mode, sizeof(mode), GetModeName());
    char status[16];
    if (players == 0)
    {
        strcopy(status, sizeof(status), "quiet");
    }
    else if (g_RunActive)
    {
        strcopy(status, sizeof(status), "live");
    }
    else
    {
        strcopy(status, sizeof(status), "starting");
    }

    JSONObject payload = new JSONObject();
    payload.SetString("serverId", serverId);
    payload.SetString("label", serverId);
    payload.SetString("map", map);
    payload.SetString("mode", mode);
    payload.SetString("missionId", mission);
    payload.SetInt("players", players);
    payload.SetInt("maxPlayers", GetConVarInt(g_CvarMvmMaxConnectedPlayers));
    payload.SetString("status", status);
    payload.SetString("connectAddress", publicAddress);
    payload.SetString("syncedAt", GetIsoTimestamp());
    char playlistId[32];
    if (GetConfiguredRenownPlaylistId(playlistId, sizeof(playlistId)))
    {
        payload.SetString("playlistId", playlistId);
    }
    g_HeartbeatSequence++;
    payload.SetInt("sequence", g_HeartbeatSequence);

    HTTPRequest request = new HTTPRequest(url);
    request.SetHeader("Authorization", "Bearer %s", token);
    request.SetHeader("Content-Type", "application/json");
    request.Post(payload, OnRenownHeartbeatResponse, 0);
    delete payload;
#endif
}

#if defined _ripext_included_
public void OnRenownHeartbeatResponse(HTTPResponse response, any value)
{
    if (response.Status < HTTPStatus_OK || response.Status >= HTTPStatus_MultipleChoices)
    {
        LogError("Renown heartbeat failed with HTTP status %d", response.Status);
    }
}
#endif

public Action Timer_RenownSync(Handle timer)
{
    for (int client = 1; client <= MaxClients; client++)
    {
        if (IsRenownPlayer(client) && g_StateLoaded[client])
        {
            SavePlayerState(client);
            SyncPlayer(client);
#if defined _ripext_included_
            RequestRenownPlayerConfig(client);
#endif
        }
    }
    RequestServerContractConfig();
    // Robot counts the API has not answered for yet, and new ones.
    SendAllRenownRobotReports();
    return Plugin_Continue;
}

void SyncPlayer(int client)
{
    if (!IsRenownPlayer(client) || !g_StateLoaded[client])
    {
        return;
    }
    char url[256], token[256], serverId[64], steamId[32], map[PLATFORM_MAX_PATH];
    GetConVarString(g_CvarSyncUrl, url, sizeof(url));
    GetConVarString(g_CvarSyncToken, token, sizeof(token));
    GetConVarString(g_CvarServerId, serverId, sizeof(serverId));
    GetRenownMapName(map, sizeof(map));
    if (url[0] == '\0' || token[0] == '\0' || !GetClientAuthId(client, AuthId_SteamID64, steamId, sizeof(steamId), true))
    {
        return;
    }

#if defined _ripext_included_
    JSONObject payload = new JSONObject();
    payload.SetString("serverId", serverId);
    payload.SetString("steamId", steamId);
    payload.SetString("map", map);
    payload.SetString("mode", GetModeName());
    payload.SetString("syncedAt", GetIsoTimestamp());
    // The API keeps Blitz runs (which start at a late wave) off the full-run
    // leaderboards, so it needs to know which playlist the run belongs to.
    char syncPlaylistId[32];
    if (GetConfiguredRenownPlaylistId(syncPlaylistId, sizeof(syncPlaylistId)))
    {
        payload.SetString("playlistId", syncPlaylistId);
    }
    g_SyncSequence[client]++;
    payload.SetInt("sequence", g_SyncSequence[client]);

    JSONObject xp = new JSONObject();
    xp.SetInt("career", GetCookieInt(client, g_CookieCareerXp));
    xp.SetInt("season", GetCookieInt(client, g_CookieSeasonXp));
    xp.SetInt("careerRank", GetCareerRank(client));
    xp.SetInt("careerTier", GetCareerTier(client));
    xp.SetInt("careerXpForLevel", GetCasualXpRequiredForLevel(GetCareerLevel(client)));
    xp.SetInt("careerXpToNext", GetCasualXpRequiredForLevel(GetCareerLevel(client) + 1));
    char careerGrade[16];
    GetCasualGradeForLevel(GetCareerLevel(client), careerGrade, sizeof(careerGrade));
    xp.SetString("careerGrade", careerGrade);
    xp.SetInt("teamSupport", GetCookieInt(client, g_CookieTeamSupportXp));
    xp.SetInt("spellShards", GetRenownSpellShards(client));
    xp.SetInt("seasonPassLevel", GetSeasonLevel(client));
    xp.SetInt("careerLevel", GetCareerLevel(client));
    xp.SetInt("seasonLevel", GetSeasonLevel(client));
    xp.SetInt("seasonTier", GetSeasonTier(client));
    xp.SetInt("seasonXpForLevel", GetCasualXpRequiredForLevel(GetSeasonLevel(client)));
    xp.SetInt("seasonXpToNext", GetCasualXpRequiredForLevel(GetSeasonLevel(client) + 1));
    char seasonGrade[16];
    GetCasualGradeForLevel(GetSeasonLevel(client), seasonGrade, sizeof(seasonGrade));
    xp.SetString("seasonGrade", seasonGrade);
    xp.SetInt("weeklyBoostBank", RENOWN_WEEKLY_BOOST_CAP);
    xp.SetInt("weeklyBoostConsumed", g_WeeklyBoostConsumed[client]);
    xp.SetInt("weeklyDailyStreak", GetCookieInt(client, g_CookieWeeklyDailyStreak));
    xp.SetInt("weeklyDailyStreakGoal", RENOWN_WEEKLY_STREAK_GOAL);
    xp.SetBool("weeklyBoostUnlocked", GetCookieInt(client, g_CookieWeeklyBoostUnlocked) == 1);
    payload.Set("xp", xp);
    delete xp;

    JSONObject stats = new JSONObject();
    for (RenownStat stat = Stat_Kills; stat < Stat_Count; stat++)
    {
        stats.SetInt(g_StatJsonNames[stat], g_Stats[client][stat]);
    }
    payload.Set("stats", stats);
    delete stats;

    // What the player owns, so the website shows the real backpack and
    // loadout. Only what the player has is listed. An API older than this
    // field refuses the whole sync, so update the API first.
    static const char inventoryClasses[9][] = { "scout", "soldier", "pyro", "demoman", "heavy", "engineer", "medic", "sniper", "spy" };
    static const char inventorySlots[3][] = { "primary", "secondary", "melee" };
    static const char inventoryTiers[RENOWN_TOKEN_TIER_COUNT][] = { "freelance", "mercenary", "commando", "elite" };
    JSONObject inventory = new JSONObject();
    JSONObject tokens = new JSONObject();
    char tokenKey[48];
    for (int tier = 0; tier < RENOWN_TOKEN_TIER_COUNT; tier++)
    {
        for (int classIndex = 0; classIndex < 9; classIndex++)
        {
            int held = GetCookieInt(client, g_CookieClassTokens[classIndex][tier]);
            if (held > 0)
            {
                FormatEx(tokenKey, sizeof(tokenKey), "class:%s:%s", inventoryTiers[tier], inventoryClasses[classIndex]);
                tokens.SetInt(tokenKey, held > 1000000 ? 1000000 : held);
            }
        }
        for (int slot = 0; slot < 3; slot++)
        {
            int held = GetCookieInt(client, g_CookieWeaponTokens[slot][tier]);
            if (held > 0)
            {
                FormatEx(tokenKey, sizeof(tokenKey), "weapon:%s:%s", inventoryTiers[tier], inventorySlots[slot]);
                tokens.SetInt(tokenKey, held > 1000000 ? 1000000 : held);
            }
        }
    }
    inventory.Set("tokens", tokens);
    delete tokens;
    JSONObject spellTokens = new JSONObject();
    for (int spell = 0; spell < RENOWN_MAX_SPELLS; spell++)
    {
        int held = GetCookieInt(client, g_CookieSpellTokens[spell]);
        if (held > 0)
        {
            spellTokens.SetInt(g_RenownSpellIds[spell], held > 1000000 ? 1000000 : held);
        }
    }
    inventory.Set("spellTokens", spellTokens);
    delete spellTokens;
    char equippedSpell[32];
    GetClientCookie(client, g_CookieEquippedSpell, equippedSpell, sizeof(equippedSpell));
    bool knownSpell = false;
    for (int spell = 0; spell < RENOWN_MAX_SPELLS; spell++)
    {
        if (StrEqual(equippedSpell, g_RenownSpellIds[spell]))
        {
            knownSpell = true;
            break;
        }
    }
    if (knownSpell)
    {
        inventory.SetString("equippedSpell", equippedSpell);
    }
    else
    {
        inventory.SetNull("equippedSpell");
    }
    payload.Set("inventory", inventory);
    delete inventory;

    JSONArray contracts = new JSONArray();
    for (int contract = 0; contract < g_ContractCount; contract++)
    {
        EnsureContractPeriod(client, contract);
        JSONObject item = new JSONObject();
        item.SetString("id", g_ContractIds[contract]);
        item.SetInt("progress", g_ContractProgress[client][contract]);
        item.SetBool("completed", g_ContractCompleted[client][contract]);
        contracts.Push(item);
        delete item;
    }
    payload.Set("contracts", contracts);
    delete contracts;

    JSONObject run = new JSONObject();
    run.SetString("runId", g_RunId);
    run.SetString("missionId", g_CurrentMission);
    run.SetInt("wave", g_RunBestWave);
    run.SetInt("durationSeconds", GetRunDurationSeconds());
    run.SetBool("completed", g_RunCompleted);
    run.SetInt("stars", g_RunStars);
    run.SetInt("ducksEarned", g_RunDucks);
    JSONArray waveStars = new JSONArray();
    int waveCount = g_RunBestWave < RENOWN_MAX_WAVE_RECORDS ? g_RunBestWave : RENOWN_MAX_WAVE_RECORDS;
    for (int wave = 0; wave < waveCount; wave++) waveStars.PushInt(g_WaveStars[wave]);
    run.Set("waveStars", waveStars);
    delete waveStars;
    payload.Set("run", run);
    delete run;

    HTTPRequest request = new HTTPRequest(url);
    request.SetHeader("Authorization", "Bearer %s", token);
    request.SetHeader("Content-Type", "application/json");
    // The answer can name achievements this merc just reached. It is matched
    // to the merc by user ID, because the slot can change hands meanwhile.
    request.Post(payload, OnRenownSyncResponse, GetClientUserId(client));
    delete payload;
#else
    // Install REST in Pawn (sm-ripext) to enable JSON sync. SQLite remains
    // authoritative and safe when the extension is intentionally absent.
#endif
}

#if defined _ripext_included_
void RequestRenownPlayerConfig(int client)
{
    if (!IsRenownPlayer(client))
    {
        return;
    }
    char url[256], token[256], serverId[64], steamId[32];
    GetConVarString(g_CvarSyncUrl, url, sizeof(url));
    GetConVarString(g_CvarSyncToken, token, sizeof(token));
    GetConVarString(g_CvarServerId, serverId, sizeof(serverId));
    if (url[0] == '\0' || token[0] == '\0' || !GetClientAuthId(client, AuthId_SteamID64, steamId, sizeof(steamId), true))
    {
        return;
    }
    ReplaceString(url, sizeof(url), "/server-sync", "/player-config", false);
    HTTPRequest request = new HTTPRequest(url);
    request.AppendQueryParam("serverId", "%s", serverId);
    request.AppendQueryParam("steamId", "%s", steamId);
    request.SetHeader("Authorization", "Bearer %s", token);
    request.Get(OnRenownPlayerConfigResponse, GetClientUserId(client));
}

public void OnRenownPlayerConfigResponse(HTTPResponse response, any userId)
{
    // This answer holds one Steam account's shards and imprints. A client slot
    // can change hands while the request is in flight, so match it to the
    // player by user ID, never by slot.
    int client = GetClientOfUserId(userId);
    if (response.Status != HTTPStatus_OK || client == 0 || !IsRenownPlayer(client))
    {
        return;
    }
    JSONObject root = view_as<JSONObject>(response.Data);
    int shards = root.GetInt("spellShards");
    if (shards < 0)
    {
        return;
    }
    SetCookieInt(client, g_CookieSpellShards, shards);

    for (int item = 0; item < RENOWN_MAX_SPELL_SHOP_ITEMS; item++)
    {
        SetCookieInt(client, g_CookieSpellShopOwned[item], 0);
    }
    if (root.HasKey("ownedSpellItems"))
    {
        JSON ownedData = root.Get("ownedSpellItems");
        JSONArray owned = view_as<JSONArray>(ownedData);
        if (owned != null)
        {
            for (int index = 0; index < owned.Length; index++)
            {
                char itemId[64];
                if (owned.GetString(index, itemId, sizeof(itemId)))
                {
                    int item = FindRenownShopItem(itemId);
                    if (item >= 0)
                    {
                        SetCookieInt(client, g_CookieSpellShopOwned[item], 1);
                    }
                }
            }
        }
        delete owned;
    }
    if (root.HasKey("weaponSpells"))
    {
        JSON weaponData = root.Get("weaponSpells");
        JSONObject weapons = view_as<JSONObject>(weaponData);
        if (weapons != null)
        {
            for (int slot = 0; slot < 3; slot++)
            {
                char attribute[64];
                if (weapons.GetString(g_RenownShopSlotNames[slot], attribute, sizeof(attribute)) && IsRenownShopAttribute(attribute))
                {
                    SetClientCookie(client, g_CookieWeaponSpell[slot], attribute);
                }
                else
                {
                    SetClientCookie(client, g_CookieWeaponSpell[slot], "");
                }
            }
        }
        delete weapons;
    }
    QueueRenownWeaponImprintApplication(client);
}

public void OnRenownSyncResponse(HTTPResponse response, any userId)
{
    if (response.Status < HTTPStatus_OK || response.Status >= HTTPStatus_MultipleChoices)
    {
        LogError("Renown backend sync failed with HTTP status %d", response.Status);
        return;
    }
    int client = GetClientOfUserId(userId);
    if (client >= 1 && client <= MaxClients)
    {
        AnnounceRenownAchievements(client, response);
        AnnounceRenownMastery(client, response);
    }
}
#endif

void RequestServerContractConfig()
{
#if defined _ripext_included_
    char url[256], token[256], serverId[64];
    GetConVarString(g_CvarSyncUrl, url, sizeof(url));
    GetConVarString(g_CvarSyncToken, token, sizeof(token));
    GetConVarString(g_CvarServerId, serverId, sizeof(serverId));
    if (url[0] == '\0' || token[0] == '\0')
    {
        return;
    }
    ReplaceString(url, sizeof(url), "/server-sync", "/server-config", false);
    HTTPRequest request = new HTTPRequest(url);
    request.AppendQueryParam("serverId", "%s", serverId);
    request.SetHeader("Authorization", "Bearer %s", token);
    request.Get(OnRenownContractConfigResponse, 0);
#endif
}

#if defined _ripext_included_
public void OnRenownContractConfigResponse(HTTPResponse response, any value)
{
    if (response.Status != HTTPStatus_OK)
    {
        return;
    }
    JSONObject root = view_as<JSONObject>(response.Data);
    if (!root.HasKey("contracts"))
    {
        return;
    }
    JSON contractData = root.Get("contracts");
    ApplyServerContracts(contractData);
    delete contractData;
}
#endif

int GetRunDurationSeconds()
{
    if (g_RunStartedAt <= 0.0)
    {
        return 0;
    }
    int duration = RoundToFloor(GetGameTime() - g_RunStartedAt);
    return duration < 0 ? 0 : duration;
}

char[] GetIsoTimestamp()
{
    static char timestamp[32], localTimestamp[32];
    int now = GetTime();
    FormatTime(localTimestamp, sizeof(localTimestamp), "%Y-%m-%dT%H:%M:%S", now);
    int localAsUtc = ParseTime(localTimestamp, "%Y-%m-%dT%H:%M:%S");
    int offset = 0;
    if (localAsUtc > 0)
    {
        offset = localAsUtc - now;
    }
    FormatTime(timestamp, sizeof(timestamp), "%Y-%m-%dT%H:%M:%SZ", now - offset);
    return timestamp;
}
