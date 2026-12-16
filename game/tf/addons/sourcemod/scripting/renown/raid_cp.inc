#if defined _RENOWN_RAID_CP_INCLUDED
    #endinput
#endif
#define _RENOWN_RAID_CP_INCLUDED

// Raid on TF2's own control points (#99). Every planned point is a
// team_control_point with TF2's hologram on a control point base, under one
// team_control_point_master, so the HUD shows the points as icons, A to E,
// as on a control point map, and TF2 runs the capture itself:
//   - Only the live point has a capture area (trigger_capture_area); the
//     points after it wait for the one before (team_previouspoint).
//   - The points start neutral; only RED captures. One merc alone needs
//     renown_raid_capture_seconds, more go faster by TF2's capture rule.
//   - A robot on the point blocks the capture; robots alone on it push the
//     bar back. Nobody on it: a full bar drains in renown_raid_decay_seconds
//     (mp_capdeteriorate_time while the raid runs, put back after).
//   - The master never ends the round (cpm_restrict_team_cap_win 1): the raid
//     still wins and loses through raid_capture.inc.
// A map with control points of its own (mvm_mannhattan's gates), or
// renown_raid_real_points 0, keeps the plugin's own capture.
// Included from raid.inc.

#define RENOWN_RAID_CP_NAME "renown_raid_cp_%d"
#define RENOWN_RAID_CP_BASE "renown_raid_cp_base_%d"
#define RENOWN_RAID_CP_PREFIX "renown_raid_cp"
#define RENOWN_RAID_HOLOGRAM "models/effects/cappoint_hologram.mdl"
#define RENOWN_RAID_ICON_NEUTRAL "sprites/obj_icons/icon_obj_neutral"
#define RENOWN_RAID_ICON_RED "sprites/obj_icons/icon_obj_red"
#define RENOWN_RAID_ICON_BLU "sprites/obj_icons/icon_obj_blu"
// TF2's HUD types: the CTF and payload HUDs hide the control point icons.
#define RENOWN_RAID_HUDTYPE_UNDEFINED 0
#define RENOWN_RAID_HUDTYPE_CTF 1
#define RENOWN_RAID_HUDTYPE_ESCORT 3

ConVar g_CvarRaidRealPoints;
ConVar g_CvarRaidDecaySeconds;
int g_RaidMaster = INVALID_ENT_REFERENCE;
int g_RaidArea = INVALID_ENT_REFERENCE;
int g_RaidCps[RENOWN_RAID_MAX_POINTS] = { INVALID_ENT_REFERENCE, ... };
int g_RaidBases[RENOWN_RAID_MAX_POINTS] = { INVALID_ENT_REFERENCE, ... };
// The point TF2 just gave to RED, read by the next tick (-1: none).
int g_RaidCapturedPending = -1;
float g_RaidDecaySaved = -1.0;
int g_RaidHudTypeSaved = -1;

void CreateRenownRaidCpConVars()
{
    g_CvarRaidRealPoints = CreateConVar("renown_raid_real_points", "1", "Raid playlist: 1 = TF2's own control points, holograms and HUD icons; 0 = the plugin's own capture", FCVAR_NOTIFY, true, 0.0, true, 1.0);
    g_CvarRaidDecaySeconds = CreateConVar("renown_raid_decay_seconds", "20", "Raid playlist: seconds a full capture bar takes to drain when nobody holds the point", FCVAR_NOTIFY, true, 1.0, true, 600.0);
}

void RenownRaidCpMapStart()
{
    PrecacheModel(RENOWN_RAID_HOLOGRAM, true);
    // The map change took the entities; the server's settings stay.
    RestoreRenownRaidDecay();
    g_RaidReal = false;
    g_RaidMaster = INVALID_ENT_REFERENCE;
    g_RaidArea = INVALID_ENT_REFERENCE;
    for (int index = 0; index < RENOWN_RAID_MAX_POINTS; index++)
    {
        g_RaidCps[index] = INVALID_ENT_REFERENCE;
        g_RaidBases[index] = INVALID_ENT_REFERENCE;
    }
    g_RaidCapturedPending = -1;
    g_RaidHudTypeSaved = -1;
}

// TF2's points need the objective resource and a map without points of its
// own: the master would take those in and the HUD would mix them up.
bool CanRenownRaidUseRealPoints()
{
    if (!GetConVarBool(g_CvarRaidRealPoints) || FindEntityByClassname(-1, "tf_objective_resource") == -1)
    {
        return false;
    }
    return !HasRenownMapEntity("team_control_point") && !HasRenownMapEntity("team_control_point_master") && !HasRenownMapEntity("trigger_capture_area");
}

// An entity of the class that is not one of the raid's own.
bool HasRenownMapEntity(const char[] classname)
{
    int entity = -1;
    char name[64];
    while ((entity = FindEntityByClassname(entity, classname)) != -1)
    {
        GetEntPropString(entity, Prop_Data, "m_iName", name, sizeof(name));
        if (StrContains(name, RENOWN_RAID_CP_PREFIX) != 0)
        {
            return true;
        }
    }
    return false;
}

// Builds every point, its base and the master; points before g_RaidCurrent
// are RED's already. False, with nothing left behind, when one fails.
bool BuildRenownRaidControlPoints()
{
    RemoveRenownRaidControlPoints();
    for (int index = 0; index < g_RaidPointCount; index++)
    {
        if (!SpawnRenownRaidControlPoint(index))
        {
            LogError("Renown raid on %s: control point %d did not spawn, the plugin captures instead", g_CurrentMap, index);
            RemoveRenownRaidControlPoints();
            return false;
        }
    }
    int master = CreateEntityByName("team_control_point_master");
    if (master == -1)
    {
        RemoveRenownRaidControlPoints();
        return false;
    }
    DispatchKeyValue(master, "targetname", "renown_raid_cp_master");
    // 1: no team wins the round by owning every point.
    DispatchKeyValue(master, "cpm_restrict_team_cap_win", "1");
    if (!DispatchSpawn(master))
    {
        RemoveEntity(master);
        RemoveRenownRaidControlPoints();
        return false;
    }
    g_RaidMaster = EntIndexToEntRef(master);
    // Activate finds the points and fills the objective resource; RoundSpawn
    // resets their state, so the HUD builds its icons.
    ActivateEntity(master);
    AcceptEntityInput(master, "RoundSpawn");
    for (int index = 0; index < g_RaidPointCount; index++)
    {
        AcceptEntityInput(EntRefToEntIndex(g_RaidCps[index]), "RoundActivate");
    }
    ShowRenownRaidPointIcons();
    ApplyRenownRaidDecay();
    LogMessage("Renown raid on %s: %d of TF2's control points up, %.0f s for one merc, %.0f s to drain", g_CurrentMap, g_RaidPointCount, GetConVarFloat(g_CvarRaidCaptureSeconds), GetConVarFloat(g_CvarRaidDecaySeconds));
    return true;
}

bool SpawnRenownRaidControlPoint(int index)
{
    int point = CreateEntityByName("team_control_point");
    if (point == -1)
    {
        return false;
    }
    char name[32], previous[32], printName[4], number[8];
    FormatEx(name, sizeof(name), RENOWN_RAID_CP_NAME, index);
    // RED needs the point before; the first needs nothing but itself.
    FormatEx(previous, sizeof(previous), RENOWN_RAID_CP_NAME, index > 0 ? index - 1 : 0);
    GetRenownRaidPointName(index, printName, sizeof(printName));
    IntToString(index, number, sizeof(number));
    DispatchKeyValue(point, "targetname", name);
    DispatchKeyValue(point, "point_printname", printName);
    DispatchKeyValue(point, "point_index", number);
    DispatchKeyValue(point, "point_default_owner", index < g_RaidCurrent ? "2" : "0");
    DispatchKeyValue(point, "team_model_0", RENOWN_RAID_HOLOGRAM);
    DispatchKeyValue(point, "team_model_2", RENOWN_RAID_HOLOGRAM);
    DispatchKeyValue(point, "team_model_3", RENOWN_RAID_HOLOGRAM);
    DispatchKeyValue(point, "team_icon_0", RENOWN_RAID_ICON_NEUTRAL);
    DispatchKeyValue(point, "team_icon_2", RENOWN_RAID_ICON_RED);
    DispatchKeyValue(point, "team_icon_3", RENOWN_RAID_ICON_BLU);
    DispatchKeyValue(point, "team_previouspoint_2_0", previous);
    // Robots count on the point (they block it), though they never capture.
    DispatchKeyValue(point, "team_previouspoint_3_0", name);
    float origin[3];
    origin[0] = g_RaidPoints[index][0];
    origin[1] = g_RaidPoints[index][1];
    origin[2] = g_RaidPoints[index][2];
    DispatchKeyValueVector(point, "origin", origin);
    if (!DispatchSpawn(point))
    {
        RemoveEntity(point);
        return false;
    }
    TeleportEntity(point, origin, NULL_VECTOR, NULL_VECTOR);
    g_RaidCps[index] = EntIndexToEntRef(point);
    HookSingleEntityOutput(point, "OnCapTeam1", OnRenownRaidPointCaptured);
    g_RaidBases[index] = SpawnRenownRaidBase(index, origin);
    return true;
}

// TF2's control point base under the hologram, as on a control point map.
int SpawnRenownRaidBase(int index, const float origin[3])
{
    int prop = CreateEntityByName("prop_dynamic_override");
    if (prop == -1)
    {
        return INVALID_ENT_REFERENCE;
    }
    char name[32];
    FormatEx(name, sizeof(name), RENOWN_RAID_CP_BASE, index);
    DispatchKeyValue(prop, "targetname", name);
    DispatchKeyValue(prop, "model", RENOWN_RAID_MODEL);
    DispatchKeyValue(prop, "solid", "0");
    if (!DispatchSpawn(prop))
    {
        RemoveEntity(prop);
        return INVALID_ENT_REFERENCE;
    }
    TeleportEntity(prop, origin, NULL_VECTOR, NULL_VECTOR);
    return EntIndexToEntRef(prop);
}

// RED's capture (OnCapTeam1: the first playing team) of one of the points.
public Action OnRenownRaidPointCaptured(const char[] output, int caller, int activator, float delay)
{
    if (!g_RaidActive || !g_RaidReal)
    {
        return Plugin_Continue;
    }
    for (int index = 0; index < g_RaidPointCount; index++)
    {
        if (EntRefToEntIndex(g_RaidCps[index]) == caller)
        {
            g_RaidCapturedPending = index;
        }
    }
    return Plugin_Continue;
}

// Moves the capture area onto the live point and outlines its base. False,
// with TF2's points taken away, when the area does not spawn.
bool OpenRenownRaidArea()
{
    RemoveRenownEntityReference(g_RaidArea);
    // TF2's class name of the capture area (CTriggerAreaCapture).
    int area = CreateEntityByName("trigger_capture_area");
    if (area == -1)
    {
        LogError("Renown raid on %s: no trigger_capture_area could be made", g_CurrentMap);
        return false;
    }
    char name[32], seconds[16];
    FormatEx(name, sizeof(name), RENOWN_RAID_CP_NAME, g_RaidCurrent);
    FloatToString(GetRenownRaidAreaCapTime(), seconds, sizeof(seconds));
    DispatchKeyValue(area, "targetname", "renown_raid_cp_area");
    // 1: players touch it.
    DispatchKeyValue(area, "spawnflags", "1");
    DispatchKeyValue(area, "area_cap_point", name);
    DispatchKeyValue(area, "area_time_to_cap", seconds);
    DispatchKeyValue(area, "team_cancap_2", "1");
    DispatchKeyValue(area, "team_cancap_3", "0");
    DispatchKeyValue(area, "team_numcap_2", "1");
    DispatchKeyValue(area, "team_numcap_3", "1");
    DispatchKeyValue(area, "team_startcap_2", "1");
    DispatchKeyValue(area, "team_startcap_3", "1");
    if (!DispatchSpawn(area))
    {
        RemoveEntity(area);
        return false;
    }
    ActivateEntity(area);
    // A box the size of the capture radius, without a brush (SOLID_BBOX),
    // drawn by nobody (EF_NODRAW).
    SetEntityModel(area, RENOWN_RAID_MODEL);
    float radius = GetConVarFloat(g_CvarRaidRadius);
    float mins[3], maxs[3];
    mins[0] = -radius;
    mins[1] = -radius;
    mins[2] = -16.0;
    maxs[0] = radius;
    maxs[1] = radius;
    maxs[2] = RENOWN_RAID_HEIGHT;
    SetEntPropVector(area, Prop_Send, "m_vecMins", mins);
    SetEntPropVector(area, Prop_Send, "m_vecMaxs", maxs);
    SetEntProp(area, Prop_Send, "m_nSolidType", 2);
    SetEntProp(area, Prop_Send, "m_fEffects", GetEntProp(area, Prop_Send, "m_fEffects") | 32);
    float origin[3];
    origin[0] = g_RaidPoints[g_RaidCurrent][0];
    origin[1] = g_RaidPoints[g_RaidCurrent][1];
    origin[2] = g_RaidPoints[g_RaidCurrent][2];
    TeleportEntity(area, origin, NULL_VECTOR, NULL_VECTOR);
    // Links the area to its point and gives the HUD its capture time.
    AcceptEntityInput(area, "RoundSpawn");
    g_RaidArea = EntIndexToEntRef(area);
    return true;
}

// The live point's area and outline; on failure the raid goes on with the
// plugin's own capture (raid_capture.inc).
bool ShowRenownRaidRealPoint()
{
    if (!AreRenownRaidControlPointsUp() && !BuildRenownRaidControlPoints())
    {
        g_RaidReal = false;
        return false;
    }
    if (!OpenRenownRaidArea())
    {
        LogError("Renown raid on %s: the capture area did not spawn, the plugin captures instead", g_CurrentMap);
        RemoveRenownRaidControlPoints();
        g_RaidReal = false;
        return false;
    }
    char base[32];
    FormatEx(base, sizeof(base), RENOWN_RAID_CP_BASE, g_RaidCurrent);
    g_RaidGlow = CreateRenownOutline(base, RENOWN_RAID_GLOW_COLOR);
    return true;
}

// Every point and the master still stand (a map clean-up takes them).
bool AreRenownRaidControlPointsUp()
{
    if (EntRefToEntIndex(g_RaidMaster) == INVALID_ENT_REFERENCE)
    {
        return false;
    }
    for (int index = 0; index < g_RaidPointCount; index++)
    {
        if (EntRefToEntIndex(g_RaidCps[index]) == INVALID_ENT_REFERENCE)
        {
            return false;
        }
    }
    return true;
}

// One tick on TF2's points: a capture TF2 reported, the points kept up and
// the live point's progress for the radar.
void StepRenownRaidRealCapture()
{
    if (g_RaidCapturedPending == g_RaidCurrent)
    {
        g_RaidCapturedPending = -1;
        g_RaidProgress = 1.0;
        CaptureRenownRaidPoint();
        return;
    }
    g_RaidCapturedPending = -1;
    if (!AreRenownRaidControlPointsUp() || EntRefToEntIndex(g_RaidArea) == INVALID_ENT_REFERENCE)
    {
        RenownTrace("raid_points_again", "point=%d", g_RaidCurrent);
        ShowRenownRaidPoint();
        return;
    }
    g_RaidProgress = ReadRenownRaidCapProgress(g_RaidCurrent);
    if (g_RaidTicks % 4 == 0)
    {
        RenownTrace("raid_progress", "point=%d real=1 progress=%.2f", g_RaidCurrent, g_RaidProgress);
    }
}

// How far RED's capture of the point is, 0 to 1, from the objective
// resource (TF2 sends it every 3 seconds while a capture runs).
float ReadRenownRaidCapProgress(int index)
{
    int resource = FindEntityByClassname(-1, "tf_objective_resource");
    if (resource == -1 || GetEntProp(resource, Prop_Send, "m_iCappingTeam", _, index) != view_as<int>(TFTeam_Red))
    {
        return 0.0;
    }
    // The share of the capture still to go; 0 before TF2 sent the first.
    float left = GetEntPropFloat(resource, Prop_Send, "m_flLazyCapPerc", index);
    if (left <= 0.0 || left > 1.0)
    {
        return 0.0;
    }
    return 1.0 - left;
}

// area_time_to_cap: with mp_capstyle 1 one capper needs twice that.
float GetRenownRaidAreaCapTime()
{
    float seconds = GetConVarFloat(g_CvarRaidCaptureSeconds);
    ConVar capStyle = FindConVar("mp_capstyle");
    return capStyle != null && GetConVarInt(capStyle) != 0 ? seconds / 2.0 : seconds;
}

// Takes TF2's points, their bases, the area and the master away and empties
// the HUD's icons.
void RemoveRenownRaidControlPoints()
{
    bool had = EntRefToEntIndex(g_RaidMaster) != INVALID_ENT_REFERENCE;
    RemoveRenownEntityReference(g_RaidArea);
    for (int index = 0; index < RENOWN_RAID_MAX_POINTS; index++)
    {
        RemoveRenownEntityReference(g_RaidCps[index]);
        RemoveRenownEntityReference(g_RaidBases[index]);
    }
    RemoveRenownEntityReference(g_RaidMaster);
    g_RaidCapturedPending = -1;
    if (had)
    {
        ClearRenownRaidPointIcons();
    }
    RestoreRenownRaidDecay();
}

// The CTF and payload HUDs hide control point icons: the raid shows the
// default HUD while it runs.
void ShowRenownRaidPointIcons()
{
    if (FindSendPropInfo("CTFGameRulesProxy", "m_nHudType") <= 0)
    {
        return;
    }
    int hudType = GameRules_GetProp("m_nHudType");
    if (hudType == RENOWN_RAID_HUDTYPE_CTF || hudType == RENOWN_RAID_HUDTYPE_ESCORT)
    {
        g_RaidHudTypeSaved = hudType;
        GameRules_SetProp("m_nHudType", RENOWN_RAID_HUDTYPE_UNDEFINED);
    }
}

void ClearRenownRaidPointIcons()
{
    int resource = FindEntityByClassname(-1, "tf_objective_resource");
    if (resource != -1)
    {
        // No points, and a reset the clients notice, so the HUD drops the icons.
        SetEntProp(resource, Prop_Send, "m_iNumControlPoints", 0);
        SetEntProp(resource, Prop_Send, "m_bControlPointsReset", GetEntProp(resource, Prop_Send, "m_bControlPointsReset") == 0 ? 1 : 0);
    }
    if (g_RaidHudTypeSaved >= 0)
    {
        GameRules_SetProp("m_nHudType", g_RaidHudTypeSaved);
        g_RaidHudTypeSaved = -1;
    }
}

// mp_capdeteriorate_time while the raid runs, without a chat line.
void ApplyRenownRaidDecay()
{
    ConVar decay = FindConVar("mp_capdeteriorate_time");
    if (decay == null)
    {
        return;
    }
    if (g_RaidDecaySaved < 0.0)
    {
        g_RaidDecaySaved = GetConVarFloat(decay);
    }
    SetRenownQuietConVar(decay, GetConVarFloat(g_CvarRaidDecaySeconds));
}

void RestoreRenownRaidDecay()
{
    ConVar decay = FindConVar("mp_capdeteriorate_time");
    if (decay != null && g_RaidDecaySaved >= 0.0)
    {
        SetRenownQuietConVar(decay, g_RaidDecaySaved);
    }
    g_RaidDecaySaved = -1.0;
}

void SetRenownQuietConVar(ConVar convar, float value)
{
    int flags = GetConVarFlags(convar);
    SetConVarFlags(convar, flags & ~FCVAR_NOTIFY);
    SetConVarFloat(convar, value);
    SetConVarFlags(convar, flags);
}
