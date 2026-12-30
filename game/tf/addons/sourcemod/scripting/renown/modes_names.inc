#if defined _RENOWN_MODES_NAMES_INCLUDED
    #endinput
#endif
#define _RENOWN_MODES_NAMES_INCLUDED

// Modes: mode names and finding Renown players.
// Included from modes.inc.

bool IsMvMMap()
{
    if (g_CurrentMap[0] == '\0')
    {
        char map[PLATFORM_MAX_PATH];
        GetRenownMapName(map, sizeof(map));
        return StrContains(map, "mvm_", false) == 0;
    }
    return StrContains(g_CurrentMap, "mvm_", false) == 0;
}

char[] GetModeDisplayName()
{
    static char name[32];
    switch (g_Mode)
    {
        case Mode_Rift: strcopy(name, sizeof(name), "Mission");
        // A Gauntlet plays on Expedition rules under its own name.
        case Mode_Expedition: strcopy(name, sizeof(name), IsRenownGauntletRun() ? "Gauntlet" : "Expedition");
        case Mode_Aot: strcopy(name, sizeof(name), "Attack on Teufort");
    }
    return name;
}

void SetMode(RenownMode mode)
{
    g_Mode = mode;
    if (g_CvarMode != null)
    {
        SetConVarString(g_CvarMode, GetModeName());
    }
    ApplyRenownExtras();
    if (mode == Mode_Expedition)
    {
        ScheduleExpeditionObjectiveDisable();
        g_NextPressureAt = GetGameTime() + 5.0;
        if (g_CvarMvmEndless != null && IsRenownMvmRuntime())
        {
            SetConVarInt(g_CvarMvmEndless, 1);
        }
    }
    else
    {
        RestoreExpeditionBombObjective();
        if (g_CvarMvmEndless != null && IsRenownMvmRuntime())
        {
            SetConVarInt(g_CvarMvmEndless, 0);
        }
    }
    ApplyMvMPlayerLimits();
}

bool SetModeFromString(const char[] mode)
{
    if (StrEqual(mode, "rift", false))
    {
        SetMode(Mode_Rift);
        return true;
    }
    if (StrEqual(mode, "expedition", false))
    {
        SetMode(Mode_Expedition);
        return true;
    }
    if (StrEqual(mode, "aot", false))
    {
        SetMode(Mode_Aot);
        return true;
    }
    return false;
}

char[] GetModeName()
{
    static char name[24];
    switch (g_Mode)
    {
        case Mode_Rift: strcopy(name, sizeof(name), "rift");
        case Mode_Expedition: strcopy(name, sizeof(name), "expedition");
        // AOT is a normal-map route family inside Missions, not a public
        // third queue. Keep the internal enum while reporting the Mission
        // contract namespace to the server/backend.
        case Mode_Aot: strcopy(name, sizeof(name), "rift");
    }
    return name;
}

bool IsRenownPlayer(int client)
{
#if defined RENOWN_TESTS
    // The self-test's stand-in merc counts as a player (tests.inc).
    if (IsRenownTestMerc(client))
    {
        return client != g_RenownTestNoTeamMerc;
    }
#endif
    return client >= 1 && client <= MaxClients && IsClientInGame(client) && !IsFakeClient(client) && GetClientTeam(client) >= view_as<int>(TFTeam_Spectator);
}

// A merc in the server, on a team or not yet. A merc who just joined has no
// team until they pick one, so IsRenownPlayer still turns them away; their
// saved state must load then all the same (database.inc LoadPlayerState),
// or nothing they do is ever saved or synced to the API.
bool IsRenownMercInServer(int client)
{
#if defined RENOWN_TESTS
    if (IsRenownTestMerc(client))
    {
        return true;
    }
#endif
    return IsRenownPlayer(client) || (client >= 1 && client <= MaxClients && IsClientInGame(client) && !IsFakeClient(client));
}

int FillAllRenownPlayers(int actors[MAXPLAYERS + 1], int maxActors)
{
    int count = 0;
    for (int client = 1; client <= MaxClients && count < maxActors; client++)
    {
        if (IsRenownPlayer(client))
        {
            actors[count++] = client;
        }
    }
    return count;
}
