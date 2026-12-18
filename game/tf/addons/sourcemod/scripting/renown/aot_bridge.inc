#if defined _RENOWN_AOT_BRIDGE_INCLUDED
    #endinput
#endif
#define _RENOWN_AOT_BRIDGE_INCLUDED

// Renown on top of Attack on Teufort. AOT is its own plugin (aot.smx): it
// turns a normal map into Mann vs. Machine and runs the mission there.
// Renown talks to it only through <aot> and keeps its own layer on AOT maps:
// the Mode_Aot rules, credits to XP, contracts and playlist picks. Without
// aot.smx Renown runs Missions and Expeditions on MvM maps as before and
// does nothing AOT-specific on a normal map.

#define RENOWN_POPFILE_BASE_DEPTH AOT_POPFILE_BASE_DEPTH

bool IsRenownAotAvailable()
{
    return LibraryExists("aot") && GetFeatureStatus(FeatureType_Native, "AOT_IsActive") == FeatureStatus_Available;
}

// Whether this map runs as AOT: aot.smx turned it into Mann vs. Machine
// while it loaded.
bool IsRenownAotMap()
{
    return !IsMvMMap() && IsRenownAotAvailable() && AOT_IsActive();
}

// An Expedition on an AOT map plays the mission's waves without end.
void ApplyRenownAotEndless()
{
    if (g_CvarMvmEndless != null)
    {
        SetConVarInt(g_CvarMvmEndless, g_Mode == Mode_Expedition ? 1 : 0);
    }
}

bool g_RenownAotMissingLogged;

// The mission an AOT map reports in the heartbeat: the one aot.smx loaded,
// or none while aot.smx runs no mission here. The API never takes the map
// alone for an AOT mission, so a party is not told "ready" for a mission
// that never loaded (#157). Logged once a map, with the plugin's name, when
// the server is meant to run a mode.
void GetRenownAotHeartbeatMission(char[] mission, int maxlen)
{
    if (g_RenownAotRuntime && g_RenownAotPopfile[0] != '\0')
    {
        strcopy(mission, maxlen, g_RenownAotPopfile);
        SanitizeRunIdentifier(mission, maxlen);
        return;
    }
    mission[0] = '\0';
    char playlist[32];
    if (g_RenownAotMissingLogged || !(IsRenownAotPlaylistSet() || GetConfiguredRenownPlaylistId(playlist, sizeof(playlist))))
    {
        return;
    }
    g_RenownAotMissingLogged = true;
    LogError("Renown: the Attack on Teufort plugin (aot.smx) %s on %s, so this server names no mission and the queue sends nobody here", IsRenownAotAvailable() ? "loaded no mission" : "is not running", g_CurrentMap);
}

// Renown's copy of the AOT state of this map (g_RenownAotRuntime,
// g_RenownAotPopfile), read from aot.smx at map start, after the configs and
// when a playlist answer arrives.
void StartRenownAotRuntime()
{
    g_RenownAotMissingLogged = false;
    g_RenownAotRuntime = false;
    g_RenownAotPopfile[0] = '\0';
    if (!IsRenownAotMap() || !AOT_GetMission(g_RenownAotPopfile, sizeof(g_RenownAotPopfile)))
    {
        g_RenownAotPopfile[0] = '\0';
        return;
    }
    g_RenownAotRuntime = true;
    ApplyRenownAotEndless();
}

public void AOT_OnMissionLoaded(const char[] map, const char[] popfile)
{
    if (IsMvMMap())
    {
        return;
    }
    strcopy(g_RenownAotPopfile, sizeof(g_RenownAotPopfile), popfile);
    g_RenownAotRuntime = true;
    ApplyRenownAotEndless();
    // The mission's side, to the mercs already in the game (aot_side.inc).
    AnnounceRenownAotSide();
}

// While a map loads AOT asks which mission Renown will switch it to: the
// playlist's. Its spawn points then come with the map. The mission's side is
// set here too, before AOT reads it (aot_side.inc).
public Action AOT_OnPlanMission(const char[] map, char[] popfile, int maxlen)
{
    PlanRenownAotSide(map);
    return GetRenownPlaylistPopfileFor(map, popfile, maxlen) ? Plugin_Changed : Plugin_Continue;
}

// An Expedition leads the robots with its own markers
// (robot_roam.inc, modes_objectives.inc), so AOT keeps its marker off.
public Action AOT_OnRobotMarker()
{
    return g_Mode == Mode_Expedition ? Plugin_Handled : Plugin_Continue;
}

// The playlist switching an AOT map to another mission. False when aot.smx
// refused it; the running mission stays.
bool LoadRenownAotMission(const char[] popfile)
{
    return IsRenownAotAvailable() && AOT_LoadMission(popfile);
}

// The game reports the file it loaded, which for a shared template has no map
// in front. Renown's name for the running AOT mission is put back.
void RestoreRenownAotMissionName(char[] popfile, int maxlen)
{
    if (!g_RenownAotRuntime || g_RenownAotPopfile[0] == '\0' || StrEqual(popfile, g_RenownAotPopfile, false))
    {
        return;
    }
    char loadName[RENOWN_MAX_RUN_MISSION];
    AOT_GetPopfileLoadName(g_CurrentMap, g_RenownAotPopfile, loadName, sizeof(loadName));
    if (StrEqual(popfile, loadName, false))
    {
        strcopy(popfile, maxlen, g_RenownAotPopfile);
    }
}
