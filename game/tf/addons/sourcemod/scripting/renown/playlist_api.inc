#if defined _RENOWN_PLAYLIST_API_INCLUDED
    #endinput
#endif
#define _RENOWN_PLAYLIST_API_INCLUDED

// Playlists: asking the API for the playlist state.
// Included from playlist.inc.

// ---- Talking to the API ------------------------------------------------------

void GetRenownPlaylistQueryMap(char[] map, int maxlen)
{
    char raw[PLATFORM_MAX_PATH];
    GetCurrentMap(raw, sizeof(raw));
    if (!GetMapDisplayName(raw, map, maxlen))
    {
        strcopy(map, maxlen, raw);
    }
    LowercaseRenownString(map);
    for (int index = 0; map[index] != '\0'; index++)
    {
        char current = map[index];
        if (!IsCharAlpha(current) && !IsCharNumeric(current) && current != '_')
        {
            map[0] = '\0';
            return;
        }
    }
}

// The mission the playlist runs on a map: the one it is changing to, or the
// one it runs there now. False when the playlist says nothing about the map.
bool GetRenownPlaylistPopfileFor(const char[] mapName, char[] popfile, int maxlen)
{
    popfile[0] = '\0';
    if (g_PlaylistPendingPopfile[0] != '\0' && StrEqual(g_PlaylistPendingMap, mapName, false))
    {
        strcopy(popfile, maxlen, g_PlaylistPendingPopfile);
    }
    else if (g_PlaylistActive && g_Playlist.popfile[0] != '\0' && StrEqual(g_CurrentMap, mapName, false))
    {
        strcopy(popfile, maxlen, g_Playlist.popfile);
    }
    return popfile[0] != '\0';
}

void GetRenownPlaylistQueryPopfile(char[] popfile, int maxlen)
{
    popfile[0] = '\0';
    // After a playlist change the popfile to run is known before the map
    // loads it, and one map can host several missions in the same window.
    if (g_PlaylistPendingPopfile[0] != '\0' && StrEqual(g_PlaylistPendingMap, g_CurrentMap, false))
    {
        strcopy(popfile, maxlen, g_PlaylistPendingPopfile);
    }
    else if (!ReadRenownMvmPopfile(popfile, maxlen) && g_RenownAotRuntime)
    {
        strcopy(popfile, maxlen, g_RenownAotPopfile);
    }
    else
    {
        // A shared AOT template is asked for under its mission name.
        RestoreRenownAotMissionName(popfile, maxlen);
        // The Full Roster is asked for under the playlist's mission too.
        RestoreRenownRosterMissionName(popfile, maxlen);
        // And so is a generated Gauntlet mission (gauntlet_mission.inc).
        RestoreRenownGauntletMissionName(popfile, maxlen);
    }
    LowercaseRenownString(popfile);
    if (popfile[0] != '\0' && !IsRenownSafePopfileName(popfile))
    {
        popfile[0] = '\0';
    }
}

#if defined _ripext_included_
// The server id and sync token, when both are set and the sync URL is on the
// same API as renown_api_url.
bool GetRenownPlaylistIdentity(const char[] base, char[] syncUrl, int syncUrlLength, char[] token, int tokenLength, char[] serverId, int serverIdLength)
{
    if (!GetRenownServerEndpoint("/server-sync", syncUrl, syncUrlLength, token, tokenLength, serverId, serverIdLength))
    {
        return false;
    }
    TrimString(serverId);
    return serverId[0] != '\0' && StrContains(syncUrl, base, false) == 0;
}
#endif

// Whether an empty server should ask for orders on every tick: only a server
// that can name itself gets any.
bool CanRenownPlaylistTakeOrders()
{
#if defined _ripext_included_
    char base[256], syncUrl[384], token[256], serverId[64];
    return GetRenownApiBase(base, sizeof(base)) && GetRenownPlaylistIdentity(base, syncUrl, sizeof(syncUrl), token, sizeof(token), serverId, sizeof(serverId));
#else
    return false;
#endif
}

#if defined _ripext_included_
// API restarts the playlist requests met (http.inc).
RenownApiOutage g_PlaylistOutage;

// A failed answer that looks like an API restart, while the grace runs: the
// same request goes again after a while, for the same map.
bool RetryRenownPlaylistState(HTTPResponse response, int purpose)
{
    if (!IsRenownApiRestarting(response))
    {
        return false;
    }
    int now = GetTime();
    NoteRenownApiFailure(g_PlaylistOutage, now);
    if (!IsRenownApiInGrace(g_PlaylistOutage, now))
    {
        return false;
    }
    CreateTimer(GetRenownApiRetryDelay(g_PlaylistOutage), Timer_RenownPlaylistRetry, ((g_PlaylistSerial & 0xFFFFF) << 4) | purpose, TIMER_FLAG_NO_MAPCHANGE);
    return true;
}

public Action Timer_RenownPlaylistRetry(Handle timer, any value)
{
    int purpose = value & 0xF;
    // A rotation that went on without the answer needs none now.
    if ((value >> 4) == (g_PlaylistSerial & 0xFFFFF) && (purpose != PlaylistFetch_Rotation || g_PlaylistRotationStage == Rotation_Fetching))
    {
        RequestRenownPlaylistState(purpose);
    }
    return Plugin_Stop;
}
#endif

bool RequestRenownPlaylistState(int purpose)
{
    int playlist = GetConfiguredRenownPlaylist();
    if (playlist < 0)
    {
        return false;
    }
#if defined _ripext_included_
    if (GetExtensionFileStatus("rip.ext") != 1)
    {
        LogRenownPlaylistFailure("the REST in Pawn extension (rip.ext) is not loaded");
        return false;
    }
    char base[256];
    if (!GetRenownApiBase(base, sizeof(base)))
    {
        LogRenownPlaylistFailure("renown_api_url is empty");
        return false;
    }
    char url[384], map[PLATFORM_MAX_PATH], popfile[RENOWN_MAX_RUN_MISSION];
    FormatEx(url, sizeof(url), "%s/api/renown/playlists/%s/server", base, g_RenownPlaylistIds[playlist]);
    GetRenownPlaylistQueryMap(map, sizeof(map));
    GetRenownPlaylistQueryPopfile(popfile, sizeof(popfile));
    HTTPRequest request = NewRenownJsonRequest(url);
    request.AppendQueryParam("map", "%s", map);
    request.AppendQueryParam("popfile", "%s", popfile);
    // The API only names a newer modifier to a build that runs it.
    char runs[512];
    ImplodeStrings(g_RenownModifierIds, RENOWN_MODIFIER_COUNT, ",", runs, sizeof(runs));
    AppendRenownBotsIds(runs, sizeof(runs));
    request.AppendQueryParam("modifiers", "%s", runs);
    char aotSide[RENOWN_AOT_SIDE_LENGTH];
    GetRenownAotQuerySide(aotSide, sizeof(aotSide));
    if (aotSide[0] != '\0')
    {
        request.AppendQueryParam("side", "%s", aotSide);
    }
    // The server names itself with its sync token, so the API can tell it the
    // mission the queue ordered. Only to the API the token belongs to.
    char syncUrl[384], token[256], serverId[64];
    if (GetRenownPlaylistIdentity(base, syncUrl, sizeof(syncUrl), token, sizeof(token), serverId, sizeof(serverId)))
    {
        request.AppendQueryParam("serverId", "%s", serverId);
        request.SetHeader("Authorization", "Bearer %s", token);
        if (IsRenownModeAdminHeld())
        {
            // An admin's sm_renown_mode: the walk-in rule leaves it alone (#151).
            request.AppendQueryParam("held", "admin");
        }
    }
    int value = ((g_PlaylistSerial & 0xFFFFF) << 8) | (playlist << 4) | purpose;
    request.Get(OnRenownPlaylistResponse, value);
    return true;
#else
    LogRenownPlaylistFailure("this build of the plugin has no REST in Pawn support");
    return false;
#endif
}
