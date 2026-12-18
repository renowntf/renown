#if defined _RENOWN_MODES_OBJECTIVES_INCLUDED
    #endinput
#endif
#define _RENOWN_MODES_OBJECTIVES_INCLUDED

// Modes: disabled bomb objectives and the robots' markers: the hidden flags
// the robots walk to with the bomb off. Raid and Escort have one, the
// pressure flag, on a merc or the Civilian; Expeditions and the Gauntlet a
// few that roam the map (robot_roam.inc).
// Included from modes.inc.

void DisableExpeditionBombObjective()
{
    if (g_Mode != Mode_Expedition)
    {
        return;
    }
    DisableObjectiveClass("item_teamflag");
    DisableObjectiveClass("tf_generic_bomb");
}

void DisableObjectiveClass(const char[] classname)
{
    int entity = -1;
    while ((entity = FindEntityByClassname(entity, classname)) != -1)
    {
        if (IsRenownRobotMarker(entity) || FindDropRecord(entity) != -1)
        {
            continue;
        }
        if (FindDisabledObjective(entity) == -1)
        {
            g_DisabledObjectiveFlags.Push(EntIndexToEntRef(entity));
            SDKHook(entity, SDKHook_StartTouch, OnDisabledObjectiveTouch);
            SDKHook(entity, SDKHook_Touch, OnDisabledObjectiveTouch);
        }
        if (HasEntProp(entity, Prop_Send, "m_hOwnerEntity") && GetEntPropEnt(entity, Prop_Send, "m_hOwnerEntity") > 0)
        {
            AcceptEntityInput(entity, "ForceResetSilent");
        }
        AcceptEntityInput(entity, "Disable");
        SetEntityRenderMode(entity, RENDER_NONE);
    }
}

void RestoreExpeditionBombObjective()
{
    if (g_DisabledObjectiveFlags == null)
    {
        return;
    }
    for (int index = 0; index < g_DisabledObjectiveFlags.Length; index++)
    {
        int entity = EntRefToEntIndex(g_DisabledObjectiveFlags.Get(index));
        if (entity != INVALID_ENT_REFERENCE && IsValidEntity(entity))
        {
            SDKUnhook(entity, SDKHook_StartTouch, OnDisabledObjectiveTouch);
            SDKUnhook(entity, SDKHook_Touch, OnDisabledObjectiveTouch);
            AcceptEntityInput(entity, "Enable");
            SetEntityRenderMode(entity, RENDER_NORMAL);
        }
    }
    g_DisabledObjectiveFlags.Clear();
}

// Nobody picks up an objective an Expedition switched off.
public Action OnDisabledObjectiveTouch(int entity, int other)
{
    if (g_Mode == Mode_Expedition && FindDisabledObjective(entity) != -1)
    {
        return Plugin_Handled;
    }
    return Plugin_Continue;
}

// A robot (BLU) touching something Renown left on the floor for mercs.
bool IsRenownRobotTouch(int other)
{
    return other >= 1 && other <= MaxClients && IsClientInGame(other) && GetClientTeam(other) == RenownRobotTeam();
}

int FindDisabledObjective(int entity)
{
    if (g_DisabledObjectiveFlags == null)
    {
        return -1;
    }
    for (int index = 0; index < g_DisabledObjectiveFlags.Length; index++)
    {
        if (EntRefToEntIndex(g_DisabledObjectiveFlags.Get(index)) == entity)
        {
            return index;
        }
    }
    return -1;
}

void ScheduleExpeditionObjectiveDisable()
{
    if (g_ObjectiveTimer != null)
    {
        KillTimer(g_ObjectiveTimer);
    }
    g_ObjectiveTimer = CreateTimer(1.0, Timer_ApplyExpeditionObjective, _, TIMER_FLAG_NO_MAPCHANGE);
}

// g_ExpeditionPressureFlag holds an entity reference, not an index: TF2
// removes the flag on a round reset and hands its index to the next entity
// (the self-test caught a weapon view model being teleported in its place).
int GetRenownPressureFlag()
{
    if (g_ExpeditionPressureFlag == INVALID_ENT_REFERENCE)
    {
        return -1;
    }
    int entity = EntRefToEntIndex(g_ExpeditionPressureFlag);
    if (entity == INVALID_ENT_REFERENCE || !IsValidEntity(entity))
    {
        g_ExpeditionPressureFlag = INVALID_ENT_REFERENCE;
        return -1;
    }
    return entity;
}

// The pressure flag or a roam marker: a flag Renown made for the robots.
bool IsRenownRobotMarker(int entity)
{
    return entity == GetRenownPressureFlag() || FindRenownRoamMarker(entity) != -1 || IsSideQuestRobotMarker(entity);
}

// With the bomb off, the markers are the robots' only objective: TF2's
// robots walk to a flag they could carry and stand still when there is none
// (the self-test found every robot waiting at its spawn, where it cannot be
// hurt). A marker is a neutral flag of the bomb's type, so they walk to it.
// Two things keep it from becoming a bomb:
//   - nobody can touch it (OnRenownRobotMarkerTouch);
//   - it is kept "dropped". TF2 hands a flag that is "home" straight to a
//     robot that just spawned, without a touch.
// Only the robots use it, and they run on the server, so no player is sent it
// (HideRenownRobotMarker): TF2's MvM HUD shows an intelligence icon for
// every flag a player's game knows.
// True when a robot had got it in the moment it was home: it is dropped again.
bool HoldRenownRobotMarkerDropped(int flag)
{
    bool taken = false;
    int owner = GetEntPropEnt(flag, Prop_Send, "m_hOwnerEntity");
    if (owner >= 1 && owner <= MaxClients)
    {
        AcceptEntityInput(flag, "ForceDrop");
        taken = true;
    }
    if (HasEntProp(flag, Prop_Send, "m_nFlagStatus"))
    {
        SetEntProp(flag, Prop_Send, "m_nFlagStatus", RENOWN_FLAG_STATUS_DROPPED);
    }
    // A dropped flag goes home when this runs out.
    if (HasEntProp(flag, Prop_Send, "m_flResetTime"))
    {
        SetEntPropFloat(flag, Prop_Send, "m_flResetTime", GetGameTime() + 600.0);
    }
    KeepRenownRobotMarkerUnsent(flag);
    return taken;
}

void HoldPressureFlagDropped()
{
    int flag = GetRenownPressureFlag();
    if (flag != -1 && HoldRenownRobotMarkerDropped(flag))
    {
        // Taken back from a robot: put it on a merc again.
        g_NextPressureAt = 0.0;
    }
}

// FL_EDICT_DONTSEND is the engine's own state for an entity nobody gets. Taking
// FL_EDICT_ALWAYS off and refusing in a SetTransmit hook is not enough: TF2 then
// asks the flag itself, which sets FL_EDICT_ALWAYS again for every player after
// the first. A flag that is dropped sets it too, so this runs again after each
// change here and after each of the flag's thinks.
void HideRenownRobotMarker(int flag)
{
    SDKHook(flag, SDKHook_ThinkPost, KeepRenownRobotMarkerUnsent);
    KeepRenownRobotMarkerUnsent(flag);
}

public void KeepRenownRobotMarkerUnsent(int flag)
{
    SetEdictFlags(flag, (GetEdictFlags(flag) & ~(FL_EDICT_ALWAYS | FL_EDICT_PVSCHECK)) | FL_EDICT_DONTSEND);
}

// An invisible, untouchable, hidden neutral flag; -1 when TF2 made none.
int CreateRenownRobotMarker(const char[] targetname)
{
    int entity = CreateRenownPickup("item_teamflag", targetname);
    if (entity == -1)
    {
        LogError("Renown could not create the robots' marker %s", targetname);
        return -1;
    }
    SetEntityRenderMode(entity, RENDER_NONE);
    if (HasEntProp(entity, Prop_Send, "m_iTeamNum"))
    {
        SetEntProp(entity, Prop_Send, "m_iTeamNum", 0);
    }
    SDKHook(entity, SDKHook_StartTouch, OnRenownRobotMarkerTouch);
    SDKHook(entity, SDKHook_Touch, OnRenownRobotMarkerTouch);
    HideRenownRobotMarker(entity);
    return entity;
}

void CreatePressureFlag()
{
    if (GetRenownPressureFlag() != -1)
    {
        return;
    }
    int entity = CreateRenownRobotMarker("renown_expedition_pressure");
    if (entity != -1)
    {
        g_ExpeditionPressureFlag = EntIndexToEntRef(entity);
    }
}

// A merc the robots can walk to: alive and on RED. Not a spectator, whose
// camera can be anywhere.
int FindRandomLivingMerc(int exclude)
{
    int players[MAXPLAYERS + 1];
    int count = 0;
    for (int client = 1; client <= MaxClients; client++)
    {
        if (client != exclude && IsRenownPlayer(client) && GetClientTeam(client) == RenownMercTeam() && IsPlayerAlive(client))
        {
            players[count++] = client;
        }
    }
    if (count == 0)
    {
        return -1;
    }
    return players[GetRandomInt(0, count - 1)];
}

// Raid and Escort (with the Civilian down): the robots come for one merc.
void TeleportPressureFlagToRandomPlayer(int exclude)
{
    if (!IsRenownRobotMarkerWanted())
    {
        return;
    }
    int target = FindRandomLivingMerc(exclude);
    if (target == -1)
    {
        return;
    }
    CreatePressureFlag();
    int flag = GetRenownPressureFlag();
    if (flag == -1)
    {
        return;
    }
    AcceptEntityInput(flag, "ForceDrop");
    float origin[3];
    GetClientAbsOrigin(target, origin);
    origin[2] += 36.0;
    TeleportEntity(flag, origin, NULL_VECTOR, NULL_VECTOR);
    SetEntityRenderMode(flag, RENDER_NONE);
    HoldPressureFlagDropped();
    PlayRenownPressureSound(flag);
    PrintHintText(target, "The robots are coming for you");
}

public Action OnRenownRobotMarkerTouch(int entity, int other)
{
    // The marker is intentionally invisible and has no pickup reward. Nobody
    // takes it: not a robot, which would carry it to the hatch, and not a merc.
    return Plugin_Handled;
}

// Back to an ordinary flag at home first, then gone at once, not at the end
// of the frame: a round restart may follow in this frame.
void RemoveRenownRobotMarker(int flag)
{
    if (HasEntProp(flag, Prop_Send, "m_nFlagStatus"))
    {
        SetEntProp(flag, Prop_Send, "m_nFlagStatus", 0);
    }
    if (HasEntProp(flag, Prop_Send, "m_flResetTime"))
    {
        SetEntPropFloat(flag, Prop_Send, "m_flResetTime", 0.0);
    }
    RemoveEntity(flag);
}

void RemovePressureFlag()
{
    int flag = GetRenownPressureFlag();
    if (flag != -1)
    {
        RemoveRenownRobotMarker(flag);
    }
    g_ExpeditionPressureFlag = INVALID_ENT_REFERENCE;
}

// Every marker: a round restart, a lost wave, a new map, no run.
void RemoveRenownRobotMarkers()
{
    RemovePressureFlag();
    RemoveRenownRoamMarkers();
}
