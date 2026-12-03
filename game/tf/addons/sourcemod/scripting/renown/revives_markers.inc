#if defined _RENOWN_REVIVES_MARKERS_INCLUDED
    #endinput
#endif
#define _RENOWN_REVIVES_MARKERS_INCLUDED

// Revives: making and finding revive markers.
// Included from revives.inc.

void CreateReviveMarker(int owner)
{
    if (FindReviveMarkerForOwner(owner) != -1)
    {
        return;
    }

    int marker = CreateEntityByName("entity_revive_marker");
    if (marker == -1)
    {
        LogError("Renown could not create entity_revive_marker for client %d", owner);
        return;
    }
    DispatchKeyValue(marker, "targetname", "renown_revive_marker");
    if (HasEntProp(marker, Prop_Send, "m_hOwner"))
    {
        SetEntPropEnt(marker, Prop_Send, "m_hOwner", owner);
    }
    if (HasEntProp(marker, Prop_Send, "m_iTeamNum"))
    {
        SetEntProp(marker, Prop_Send, "m_iTeamNum", GetClientTeam(owner));
    }
    if (HasEntProp(marker, Prop_Send, "m_nSolidType"))
    {
        SetEntProp(marker, Prop_Send, "m_nSolidType", 2);
    }
    if (HasEntProp(marker, Prop_Send, "m_usSolidFlags"))
    {
        SetEntProp(marker, Prop_Send, "m_usSolidFlags", 8);
    }
    if (HasEntProp(marker, Prop_Send, "m_CollisionGroup"))
    {
        SetEntProp(marker, Prop_Send, "m_CollisionGroup", 1);
    }
    if (HasEntProp(marker, Prop_Send, "m_fEffects"))
    {
        SetEntProp(marker, Prop_Send, "m_fEffects", 16);
    }
    if (HasEntProp(marker, Prop_Send, "m_bSimulatedEveryTick"))
    {
        SetEntProp(marker, Prop_Send, "m_bSimulatedEveryTick", 1);
    }
    if (HasEntProp(marker, Prop_Send, "m_nBody"))
    {
        int playerClass = view_as<int>(TF2_GetPlayerClass(owner));
        SetEntProp(marker, Prop_Send, "m_nBody", playerClass > 0 ? playerClass - 1 : 0);
    }
    if (HasEntProp(marker, Prop_Send, "m_nSequence"))
    {
        SetEntProp(marker, Prop_Send, "m_nSequence", 1);
    }
    if (HasEntProp(marker, Prop_Send, "m_flPlaybackRate"))
    {
        SetEntPropFloat(marker, Prop_Send, "m_flPlaybackRate", 1.0);
    }
    if (HasEntProp(marker, Prop_Data, "m_iInitialTeamNum"))
    {
        SetEntProp(marker, Prop_Data, "m_iInitialTeamNum", GetClientTeam(owner));
    }
    BindReviveMarkerToOwner(owner, marker);
    if (!DispatchSpawn(marker) || !IsValidEntity(marker))
    {
        if (IsValidEntity(marker))
        {
            AcceptEntityInput(marker, "Kill");
        }
        return;
    }

    float origin[3];
    GetClientAbsOrigin(owner, origin);
    origin[2] += 8.0;
    TeleportEntity(marker, origin, NULL_VECTOR, NULL_VECTOR);
    SetReviveMarkerMaxHealth(marker, GetFallbackReviveMaxHealth(owner));
    SetReviveMarkerHealth(marker, 1);
    RegisterReviveMarker(marker, owner);
}

int FindReviveMarkerRecord(int marker)
{
    if (g_ReviveMarkers == null)
    {
        return -1;
    }
    for (int record = 0; record < g_ReviveMarkers.Length; record++)
    {
        if (EntRefToEntIndex(g_ReviveMarkers.Get(record, 0)) == marker)
        {
            return record;
        }
    }
    return -1;
}

// Drops a record and its heal beam, so no beam outlives its marker.
void EraseReviveMarkerRecord(int record)
{
    StopReviveBeam(record);
    g_ReviveMarkers.Erase(record);
}

void RemoveReviveMarkerRecord(int marker)
{
    int record = FindReviveMarkerRecord(marker);
    if (record != -1)
    {
        EraseReviveMarkerRecord(record);
    }
}

// Same by stored reference, for code that runs after TF2 may have removed
// the marker (and its record): a no-op when the record is already gone.
void RemoveReviveMarkerRef(int markerRef)
{
    int record = g_ReviveMarkers == null ? -1 : g_ReviveMarkers.FindValue(markerRef, 0);
    if (record != -1)
    {
        EraseReviveMarkerRecord(record);
    }
}

int FindReviveMarkerForOwner(int owner)
{
    if (g_ReviveMarkers == null)
    {
        return -1;
    }
    for (int record = 0; record < g_ReviveMarkers.Length; record++)
    {
        int marker = EntRefToEntIndex(g_ReviveMarkers.Get(record, 0));
        if (marker == INVALID_ENT_REFERENCE || !IsValidEntity(marker))
        {
            continue;
        }
        int markerOwner = g_ReviveMarkers.Get(record, 1);
        int propOwner = GetReviveMarkerOwner(marker);
        if (propOwner > 0)
        {
            markerOwner = propOwner;
        }
        if (markerOwner == owner)
        {
            return marker;
        }
    }
    return -1;
}

int GetReviveMarkerOwner(int marker)
{
    if (!IsValidEntity(marker))
    {
        return -1;
    }
    if (HasEntProp(marker, Prop_Send, "m_hOwner"))
    {
        int owner = GetEntPropEnt(marker, Prop_Send, "m_hOwner");
        if (owner > 0)
        {
            return owner;
        }
    }
    if (HasEntProp(marker, Prop_Send, "m_hOwnerEntity"))
    {
        int owner = GetEntPropEnt(marker, Prop_Send, "m_hOwnerEntity");
        if (owner > 0)
        {
            return owner;
        }
    }
    return -1;
}
