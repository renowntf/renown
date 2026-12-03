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
    }
    LowercaseRenownString(popfile);
    if (popfile[0] != '\0' && !IsRenownSafePopfileName(popfile))
    {
        popfile[0] = '\0';
    }
}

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
    int value = ((g_PlaylistSerial & 0xFFFFF) << 8) | (playlist << 4) | purpose;
    request.Get(OnRenownPlaylistResponse, value);
    return true;
#else
    LogRenownPlaylistFailure("this build of the plugin has no REST in Pawn support");
    return false;
#endif
}
