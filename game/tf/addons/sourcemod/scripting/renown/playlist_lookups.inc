#if defined _RENOWN_PLAYLIST_LOOKUPS_INCLUDED
    #endinput
#endif
#define _RENOWN_PLAYLIST_LOOKUPS_INCLUDED

// Playlists: lookups, map and popfile names, formatting.
// Included from playlist.inc.

// ---- Lookups ---------------------------------------------------------------

int FindRenownPlaylist(const char[] id)
{
    for (int index = 0; index < RENOWN_PLAYLIST_COUNT; index++)
    {
        if (StrEqual(id, g_RenownPlaylistIds[index], false))
        {
            return index;
        }
    }
    return -1;
}

// Every playlist this build runs, "missions,expeditions,...", for the heartbeat.
void ListRenownPlaylistIds(char[] list, int size)
{
    ImplodeStrings(g_RenownPlaylistIds, RENOWN_PLAYLIST_COUNT, ",", list, size);
}

int FindRenownModifier(const char[] id)
{
    for (int index = 0; index < RENOWN_MODIFIER_COUNT; index++)
    {
        if (StrEqual(id, g_RenownModifierIds[index], false))
        {
            return index;
        }
    }
    return -1;
}

// The playlist renown_playlist names, or -1 when it is empty or unknown. An
// unknown value is logged once per value. None while a party's workshop
// mission holds the server (player_mission.inc).
int GetConfiguredRenownPlaylist()
{
    if (g_CvarPlaylist == null || IsRenownPlayerMissionHeld())
    {
        return -1;
    }
    char id[64];
    GetConVarString(g_CvarPlaylist, id, sizeof(id));
    TrimString(id);
    if (id[0] == '\0')
    {
        return -1;
    }
    int playlist = FindRenownPlaylist(id);
    // Attack on Teufort is a server type, not a playlist (server_pool.inc).
    if (playlist == -1 && !StrEqual(id, RENOWN_AOT_TYPE, false) && !StrEqual(id, g_PlaylistBadIdLogged))
    {
        strcopy(g_PlaylistBadIdLogged, sizeof(g_PlaylistBadIdLogged), id);
        LogError("renown_playlist \"%s\" is not a playlist. Use missions, expeditions, blitz, elite, raid, escort, invasion, gauntlet, civilian, fort or aot, or leave it empty. Running plain renown_mode rules.", id);
    }
    return playlist;
}

// For code included before this file, which cannot see the id table.
bool GetConfiguredRenownPlaylistId(char[] buffer, int maxlen)
{
    int playlist = GetConfiguredRenownPlaylist();
    if (playlist < 0)
    {
        buffer[0] = '\0';
        return false;
    }
    strcopy(buffer, maxlen, g_RenownPlaylistIds[playlist]);
    return true;
}

// A Steam Workshop id: digits only, so it is safe in a console command.
bool IsRenownWorkshopId(const char[] value)
{
    int length = strlen(value);
    if (length < 6 || length >= RENOWN_WORKSHOP_ID_LENGTH)
    {
        return false;
    }
    for (int index = 0; index < length; index++)
    {
        if (!IsCharNumeric(value[index]))
        {
            return false;
        }
    }
    return true;
}

// The Workshop id the playlist gave for a map, or an empty string for a map
// from the maps folder.
void GetRenownPlaylistWorkshopId(const char[] map, char[] workshopId, int maxlen)
{
    workshopId[0] = '\0';
    if (g_PlaylistFreshValid && StrEqual(map, g_PlaylistFresh.nextMap, false))
    {
        strcopy(workshopId, maxlen, g_PlaylistFresh.nextWorkshopId);
    }
    else if (g_PlaylistActive && StrEqual(map, g_Playlist.nextMap, false))
    {
        strcopy(workshopId, maxlen, g_Playlist.nextWorkshopId);
    }
}

// Writes the name the engine loads for a Renown map and says whether the
// server can load it. A Workshop map is loaded as "workshop/<id>"; Steam
// downloads it first when this server does not have it yet.
bool GetRenownLevelName(const char[] map, const char[] workshopId, char[] level, int maxlen)
{
    if (StrEqual(map, g_CurrentMap, false))
    {
        // A reload: the running map under the name the engine knows it by.
        GetCurrentMap(level, maxlen);
        return true;
    }
    if (workshopId[0] == '\0')
    {
        strcopy(level, maxlen, map);
        return IsMapValid(map);
    }
    char wanted[PLATFORM_MAX_PATH];
    FormatEx(wanted, sizeof(wanted), "workshop/%s", workshopId);
    FindMapResult found = FindMap(wanted, level, maxlen);
    if (found == FindMap_NotFound)
    {
        return false;
    }
    if (found == FindMap_PossiblyAvailable)
    {
        strcopy(level, maxlen, wanted);
    }
    return true;
}

// Tells the engine what comes after this map. For a Workshop map it also has
// Steam download the map now, so that the change itself does not wait for it.
void PrepareRenownPlaylistNextMap(RenownPlaylistSnapshot snapshot)
{
    if (snapshot.nextMap[0] == '\0')
    {
        return;
    }
    if (snapshot.nextWorkshopId[0] != '\0')
    {
        char wanted[PLATFORM_MAX_PATH], level[PLATFORM_MAX_PATH];
        ServerCommand("tf_workshop_map_sync %s", snapshot.nextWorkshopId);
        FormatEx(wanted, sizeof(wanted), "workshop/%s", snapshot.nextWorkshopId);
        FindMapResult found = FindMap(wanted, level, sizeof(level));
        if (found != FindMap_NotFound && found != FindMap_PossiblyAvailable)
        {
            SetNextMap(level);
        }
        return;
    }
    if (IsMapValid(snapshot.nextMap))
    {
        SetNextMap(snapshot.nextMap);
    }
}

int CountRenownPlaylistHumans()
{
    int humans = 0;
    for (int client = 1; client <= MaxClients; client++)
    {
        // Connecting players count too: right after a map change everyone is
        // still loading in.
        if (IsClientConnected(client) && !IsFakeClient(client) && !IsClientSourceTV(client) && !IsClientReplay(client))
        {
            humans++;
        }
    }
    return humans;
}

// Nobody is on, and nobody who dropped out of the run may still come back to
// it: the server is free for another map, mission or playlist (#698).
bool IsRenownPlaylistEmpty()
{
    return CountRenownPlaylistHumans() == 0 && CountRenownRunSeats() == 0;
}

bool IsRenownMvmWaveRunning()
{
    return IsRenownMvmRuntime() && GameRules_GetRoundState() == RoundState_RoundRunning;
}

void FormatRenownMultiplier(float value, char[] buffer, int maxlen)
{
    FormatEx(buffer, maxlen, "%.2f", value);
    int length = strlen(buffer);
    while (length > 0 && buffer[length - 1] == '0')
    {
        buffer[--length] = '\0';
    }
    if (length > 0 && buffer[length - 1] == '.')
    {
        buffer[--length] = '\0';
    }
}

void FormatRenownDuration(int seconds, char[] buffer, int maxlen)
{
    if (seconds < 0)
    {
        seconds = 0;
    }
    if (seconds < 60)
    {
        FormatEx(buffer, maxlen, "%ds", seconds);
    }
    else if (seconds < 3600)
    {
        FormatEx(buffer, maxlen, "%dm", seconds / 60);
    }
    else if (seconds < 86400)
    {
        FormatEx(buffer, maxlen, "%dh %02dm", seconds / 3600, (seconds / 60) % 60);
    }
    else
    {
        FormatEx(buffer, maxlen, "%dd %dh", seconds / 86400, (seconds / 3600) % 24);
    }
}

void FormatRenownModifierList(int bits, char[] buffer, int maxlen)
{
    buffer[0] = '\0';
    for (int index = 0; index < RENOWN_MODIFIER_COUNT; index++)
    {
        if ((bits & (1 << index)) == 0)
        {
            continue;
        }
        if (buffer[0] != '\0')
        {
            StrCat(buffer, maxlen, ", ");
        }
        StrCat(buffer, maxlen, g_RenownModifierLabels[index]);
    }
    int bots = RenownBotsLevel(bits);
    if (bots > 1)
    {
        char label[16];
        FormatRenownBotsLabel(bots, label, sizeof(label));
        Format(buffer, maxlen, "%s%s%s", buffer, buffer[0] != '\0' ? ", " : "", label);
    }
    if (buffer[0] == '\0')
    {
        strcopy(buffer, maxlen, "no modifiers");
    }
}

void LogRenownPlaylistFailure(const char[] format, any ...)
{
    if (g_PlaylistFailureLogged)
    {
        return;
    }
    g_PlaylistFailureLogged = true;
    char reason[256], id[64];
    VFormat(reason, sizeof(reason), format, 2);
    GetConVarString(g_CvarPlaylist, id, sizeof(id));
    LogError("Renown playlist \"%s\" is unavailable: %s. Keeping %s with its current rules and asking again on the next map. Further failures are not logged until it works again.", id, reason, g_CurrentMap);
}
