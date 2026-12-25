#if defined _RENOWN_RAID_HUD_INCLUDED
    #endinput
#endif
#define _RENOWN_RAID_HUD_INCLUDED

// Raid: what marks the live point (TF2's control point base with an outline,
// the ring on the capture radius, TF2's training annotation) and the line
// at the top of the screen. Included from raid.inc.

// Puts the base, its outline and the annotation on the live point.
void ShowRenownRaidPoint()
{
    RemoveRenownRaidPoint();
    float point[3];
    point[0] = g_RaidPoints[g_RaidCurrent][0];
    point[1] = g_RaidPoints[g_RaidCurrent][1];
    point[2] = g_RaidPoints[g_RaidCurrent][2];
    // TF2's points stand already: the live one gets the capture area and the
    // outline (raid_cp.inc). When they fail, the plugin's own base comes up.
    int prop = g_RaidReal && ShowRenownRaidRealPoint() ? -1 : CreateEntityByName("prop_dynamic_override");
    if (prop != -1)
    {
        DispatchKeyValue(prop, "targetname", RENOWN_RAID_TARGETNAME);
        DispatchKeyValue(prop, "model", RENOWN_RAID_MODEL);
        DispatchKeyValue(prop, "solid", "0");
        if (DispatchSpawn(prop) && IsValidEntity(prop))
        {
            TeleportEntity(prop, point, NULL_VECTOR, NULL_VECTOR);
            g_RaidProp = EntIndexToEntRef(prop);
            g_RaidGlow = CreateRenownOutline(RENOWN_RAID_TARGETNAME, RENOWN_RAID_GLOW_COLOR);
        }
        else if (IsValidEntity(prop))
        {
            AcceptEntityInput(prop, "Kill");
        }
    }
    char name[4];
    GetRenownRaidPointName(g_RaidCurrent, name, sizeof(name));
    RenownTrace("raid_point_live", "point=%s x=%.0f y=%.0f z=%.0f prop=%d glow=%d", name, point[0], point[1], point[2], EntRefToEntIndex(g_RaidProp), EntRefToEntIndex(g_RaidGlow));
    LogMessage("Renown raid on %s: point %s is live at %.0f %.0f %.0f (base %d, outline %d)", g_CurrentMap, name, point[0], point[1], point[2], EntRefToEntIndex(g_RaidProp), EntRefToEntIndex(g_RaidGlow));
    ShowRenownRaidMarkers();
    if (!g_RaidReal)
    {
        DrawRenownRaidRing();
    }
}

// The point's base is gone (it failed to spawn, or the map took it): it is
// built again, so the live point never stands without one (#100).
void KeepRenownRaidPointShown()
{
    // TF2's points are kept up every tick (StepRenownRaidRealCapture).
    if (!g_RaidReal && EntRefToEntIndex(g_RaidProp) == INVALID_ENT_REFERENCE)
    {
        RenownTrace("raid_point_again", "point=%d", g_RaidCurrent);
        ShowRenownRaidPoint();
    }
}

void RemoveRenownRaidPoint()
{
    RemoveRenownEntityReference(g_RaidGlow);
    RemoveRenownEntityReference(g_RaidProp);
    HideRenownWorldAnnotationFromAll(RENOWN_RAID_ANNOTATION_ID);
}

// "Point B · capture", with the distance, to everyone through walls.
void ShowRenownRaidMarkers()
{
    char name[4], text[32];
    GetRenownRaidPointName(g_RaidCurrent, name, sizeof(name));
    FormatEx(text, sizeof(text), "Point %s · capture", name);
    float marker[3];
    marker[0] = g_RaidPoints[g_RaidCurrent][0];
    marker[1] = g_RaidPoints[g_RaidCurrent][1];
    marker[2] = g_RaidPoints[g_RaidCurrent][2] + 72.0;
    ShowRenownWorldAnnotationToAll(RENOWN_RAID_ANNOTATION_ID, marker, text, 11.0);
}

// A ring on the capture radius for one second. The temp entity's sizes are
// diameters; the start is a little smaller so the client draws the ring.
void DrawRenownRaidRing()
{
    float center[3];
    center[0] = g_RaidPoints[g_RaidCurrent][0];
    center[1] = g_RaidPoints[g_RaidCurrent][1];
    center[2] = g_RaidPoints[g_RaidCurrent][2] + 8.0;
    float diameter = GetConVarFloat(g_CvarRaidRadius) * 2.0;
    int color[4] = { 207, 106, 50, 255 };
    TE_SetupBeamRingPoint(center, diameter - 4.0, diameter, g_RaidBeamSprite, g_RaidHaloSprite, 0, 15, 1.0, 6.0, 0.0, color, 0, 0);
    TE_SendToAll();
}

// "Raid · Point B · 2 of 5 · 7:42" at the top of the screen, in the raid's orange.
void ShowRenownRaidHud()
{
    // After the end the mission-over line has the place (mission_end.inc).
    if (IsRenownMissionOver())
    {
        return;
    }
    char name[4], clock[16], line[96];
    GetRenownRaidPointName(g_RaidCurrent, name, sizeof(name));
    FormatRenownObjectiveClock(clock, sizeof(clock));
    FormatEx(line, sizeof(line), "Raid · Point %s · %d of %d · %s", name, g_RaidCurrent + 1, g_RaidPointCount, clock);
    ShowRenownObjectiveHud(g_RaidHud, 207, 106, 50, RENOWN_RAID_TICK + 0.35, line);
}
