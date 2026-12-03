#if defined _RENOWN_INVASION_STATION_INCLUDED
    #endinput
#endif
#define _RENOWN_INVASION_STATION_INCLUDED

// Invasion's upgrade station in BLU's spawn room. The map's own station
// (RED's) is copied to a BLU spawn point: its func_upgradestation brush and
// the dynamic props around it (the hologram signs, models/props_mvm/
// mvm_upgrade_sign.mdl) with the same models, animation and layout. The
// station machine is static map geometry on stock maps, so TF2's own model
// of it (mvm_upgrade_center.mdl) is placed under the signs. TF2's station
// has no team check (CUpgrades::UpgradeTouch, MVM_Upgrade in
// tf_gamerules.cpp), so a robot inside it buys stock MvM upgrades with
// m_nCurrency, which the ledger keeps (invasion_credits.inc). The
// augmentation menu opens as a robot walks in (invasion_augments.inc).
//
// RED is bots only, so the holograms over RED's stations are hidden.

#define RENOWN_STATION_RADIUS 420.0
#define RENOWN_STATION_MACHINE "models/props_mvm/mvm_upgrade_center.mdl"
#define RENOWN_STATION_NAME "renown_invasion_station"

ArrayList g_RenownStationParts;
ArrayList g_RenownHiddenHolograms;

void InitRenownInvasionStation()
{
    g_RenownStationParts = new ArrayList();
    g_RenownHiddenHolograms = new ArrayList();
}

bool IsRenownStationHologramModel(const char[] model)
{
    return StrContains(model, "mvm_upgrade_sign", false) != -1;
}

// The world-space centre of a brush or model's bounds, at its floor.
void GetRenownEntityFloorCenter(int entity, float center[3])
{
    float origin[3], mins[3], maxs[3];
    GetEntPropVector(entity, Prop_Data, "m_vecAbsOrigin", origin);
    GetEntPropVector(entity, Prop_Send, "m_vecMins", mins);
    GetEntPropVector(entity, Prop_Send, "m_vecMaxs", maxs);
    center[0] = origin[0] + (mins[0] + maxs[0]) * 0.5;
    center[1] = origin[1] + (mins[1] + maxs[1]) * 0.5;
    center[2] = origin[2] + mins[2];
}

// The map's own station, or -1.
int FindRenownMapStation()
{
    int station = -1;
    while ((station = FindEntityByClassname(station, "func_upgradestation")) != -1)
    {
        char name[64];
        GetEntPropString(station, Prop_Data, "m_iName", name, sizeof(name));
        if (!StrEqual(name, RENOWN_STATION_NAME))
        {
            return station;
        }
    }
    return -1;
}

// A BLU spawn point inside a BLU spawn room, or false.
bool FindRenownBluStationSpot(float spot[3])
{
    int spawn = -1;
    while ((spawn = FindEntityByClassname(spawn, "info_player_teamspawn")) != -1)
    {
        if (GetEntProp(spawn, Prop_Send, "m_iTeamNum") != view_as<int>(TFTeam_Blue) || GetEntProp(spawn, Prop_Data, "m_bDisabled") != 0)
        {
            continue;
        }
        GetEntPropVector(spawn, Prop_Data, "m_vecAbsOrigin", spot);
        if (IsRenownPointInBluSpawnRoom(spot))
        {
            return true;
        }
    }
    return false;
}

bool IsRenownPointInBluSpawnRoom(const float point[3])
{
    int room = -1;
    while ((room = FindEntityByClassname(room, "func_respawnroom")) != -1)
    {
        if (GetEntProp(room, Prop_Send, "m_iTeamNum") != view_as<int>(TFTeam_Blue))
        {
            continue;
        }
        float origin[3], mins[3], maxs[3];
        GetEntPropVector(room, Prop_Data, "m_vecAbsOrigin", origin);
        GetEntPropVector(room, Prop_Send, "m_vecMins", mins);
        GetEntPropVector(room, Prop_Send, "m_vecMaxs", maxs);
        bool inside = true;
        for (int axis = 0; axis < 3 && inside; axis++)
        {
            inside = point[axis] >= origin[axis] + mins[axis] - 1.0 && point[axis] <= origin[axis] + maxs[axis] + 1.0;
        }
        if (inside)
        {
            return true;
        }
    }
    return false;
}

void BuildRenownInvasionStation()
{
    RemoveRenownInvasionStation();
    int mapStation = FindRenownMapStation();
    float spot[3];
    if (mapStation == -1 || !FindRenownBluStationSpot(spot))
    {
        LogError("Renown Invasion found no %s on %s; the robots have no upgrade station", mapStation == -1 ? "upgrade station" : "BLU spawn room", g_CurrentMap);
        return;
    }
    float anchor[3], offset[3];
    GetRenownEntityFloorCenter(mapStation, anchor);
    SubtractVectors(spot, anchor, offset);
    CloneRenownStationTrigger(mapStation, offset);
    SpawnRenownStationMachine(spot);
    int prop = -1;
    while ((prop = FindEntityByClassname(prop, "prop_dynamic*")) != -1)
    {
        float origin[3];
        char model[PLATFORM_MAX_PATH];
        GetEntPropVector(prop, Prop_Data, "m_vecAbsOrigin", origin);
        GetEntPropString(prop, Prop_Data, "m_ModelName", model, sizeof(model));
        if (IsRenownStationHologramModel(model) && GetVectorDistance(origin, anchor) <= RENOWN_STATION_RADIUS)
        {
            CloneRenownStationProp(prop, offset);
        }
    }
    HideRenownRedStationHolograms();
    LogMessage("Renown Invasion built the BLU upgrade station on %s at %.0f %.0f %.0f (%d parts)", g_CurrentMap, spot[0], spot[1], spot[2], g_RenownStationParts.Length);
    RenownTrace("invasion_station", "x=%.0f y=%.0f z=%.0f parts=%d hidden=%d", spot[0], spot[1], spot[2], g_RenownStationParts.Length, g_RenownHiddenHolograms.Length);
}

// The same brush, moved by offset.
void CloneRenownStationTrigger(int mapStation, const float offset[3])
{
    char model[PLATFORM_MAX_PATH];
    GetEntPropString(mapStation, Prop_Data, "m_ModelName", model, sizeof(model));
    int trigger = CreateEntityByName("func_upgradestation");
    if (trigger == -1)
    {
        return;
    }
    DispatchKeyValue(trigger, "targetname", RENOWN_STATION_NAME);
    DispatchKeyValue(trigger, "model", model);
    DispatchKeyValue(trigger, "spawnflags", "1");
    DispatchSpawn(trigger);
    ActivateEntity(trigger);
    float origin[3];
    GetEntPropVector(mapStation, Prop_Data, "m_vecAbsOrigin", origin);
    AddVectors(origin, offset, origin);
    TeleportEntity(trigger, origin, NULL_VECTOR, NULL_VECTOR);
    SDKHook(trigger, SDKHook_StartTouchPost, OnRenownStationTouch);
    g_RenownStationParts.Push(EntIndexToEntRef(trigger));
}

// The same model, skin, size and animation, moved by offset.
void CloneRenownStationProp(int prop, const float offset[3])
{
    char model[PLATFORM_MAX_PATH];
    GetEntPropString(prop, Prop_Data, "m_ModelName", model, sizeof(model));
    if (model[0] == '\0' || g_RenownStationParts.FindValue(EntIndexToEntRef(prop)) != -1)
    {
        return;
    }
    int clone = CreateEntityByName("prop_dynamic_override");
    if (clone == -1)
    {
        return;
    }
    char skin[8];
    IntToString(GetEntProp(prop, Prop_Send, "m_nSkin"), skin, sizeof(skin));
    DispatchKeyValue(clone, "targetname", RENOWN_STATION_NAME);
    DispatchKeyValue(clone, "model", model);
    DispatchKeyValue(clone, "skin", skin);
    DispatchKeyValue(clone, "solid", "0");
    DispatchSpawn(clone);
    float origin[3], angles[3];
    GetEntPropVector(prop, Prop_Data, "m_vecAbsOrigin", origin);
    GetEntPropVector(prop, Prop_Data, "m_angAbsRotation", angles);
    AddVectors(origin, offset, origin);
    TeleportEntity(clone, origin, angles, NULL_VECTOR);
    SetEntPropFloat(clone, Prop_Send, "m_flModelScale", GetEntPropFloat(prop, Prop_Send, "m_flModelScale"));
    SetEntProp(clone, Prop_Send, "m_nSequence", GetEntProp(prop, Prop_Send, "m_nSequence"));
    SetEntPropFloat(clone, Prop_Send, "m_flPlaybackRate", GetEntPropFloat(prop, Prop_Send, "m_flPlaybackRate"));
    g_RenownStationParts.Push(EntIndexToEntRef(clone));
}

// TF2's station machine, facing the same way as the spawn point.
void SpawnRenownStationMachine(const float spot[3])
{
    int machine = CreateEntityByName("prop_dynamic_override");
    if (machine == -1)
    {
        return;
    }
    PrecacheModel(RENOWN_STATION_MACHINE);
    DispatchKeyValue(machine, "targetname", RENOWN_STATION_NAME);
    DispatchKeyValue(machine, "model", RENOWN_STATION_MACHINE);
    DispatchKeyValue(machine, "solid", "0");
    DispatchSpawn(machine);
    TeleportEntity(machine, spot, NULL_VECTOR, NULL_VECTOR);
    g_RenownStationParts.Push(EntIndexToEntRef(machine));
}

// Every hologram sign of the map's own stations, not the copies.
void HideRenownRedStationHolograms()
{
    int prop = -1;
    while ((prop = FindEntityByClassname(prop, "prop_dynamic*")) != -1)
    {
        char model[PLATFORM_MAX_PATH], name[64];
        GetEntPropString(prop, Prop_Data, "m_ModelName", model, sizeof(model));
        GetEntPropString(prop, Prop_Data, "m_iName", name, sizeof(name));
        if (IsRenownStationHologramModel(model) && !StrEqual(name, RENOWN_STATION_NAME))
        {
            SetRenownEntityDrawn(prop, false);
            g_RenownHiddenHolograms.Push(EntIndexToEntRef(prop));
        }
    }
}

void RemoveRenownInvasionStation()
{
    if (g_RenownStationParts == null)
    {
        return;
    }
    for (int index = 0; index < g_RenownStationParts.Length; index++)
    {
        int reference = g_RenownStationParts.Get(index);
        RemoveRenownEntityReference(reference);
    }
    g_RenownStationParts.Clear();
    for (int index = 0; index < g_RenownHiddenHolograms.Length; index++)
    {
        int hologram = EntRefToEntIndex(g_RenownHiddenHolograms.Get(index));
        if (hologram > MaxClients)
        {
            SetRenownEntityDrawn(hologram, true);
        }
    }
    g_RenownHiddenHolograms.Clear();
}

// A robot walks into the station: the augmentations are on offer.
public void OnRenownStationTouch(int trigger, int other)
{
    if (g_RenownInvasion && other >= 1 && other <= MaxClients && IsRenownInvasionBluPlayer(other) && !IsFakeClient(other))
    {
        ShowRenownAugmentMenu(other);
    }
}

// A new map: the copies and the hidden signs went with the old one.
void ForgetRenownStationParts()
{
    if (g_RenownStationParts != null)
    {
        g_RenownStationParts.Clear();
        g_RenownHiddenHolograms.Clear();
    }
}
