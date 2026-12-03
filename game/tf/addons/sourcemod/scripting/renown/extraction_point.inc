#if defined _RENOWN_EXTRACTION_POINT_INCLUDED
    #endinput
#endif
#define _RENOWN_EXTRACTION_POINT_INCLUDED

// Extraction: finding, opening, marking and closing the Teleporter.
// Included from extraction.inc.

float GetRenownNearestMercDistance(const float origin[3])
{
    float nearest = -1.0;
    for (int client = 1; client <= MaxClients; client++)
    {
        if (!IsRenownPlayer(client) || !IsPlayerAlive(client) || GetClientTeam(client) != view_as<int>(TFTeam_Red))
        {
            continue;
        }
        float position[3];
        GetClientAbsOrigin(client, position);
        float distance = GetVectorDistance(position, origin);
        if (nearest < 0.0 || distance < nearest)
        {
            nearest = distance;
        }
    }
    return nearest;
}

// A ground spot a merc can stand on. It comes from the same checked nav
// spots the robots arrive on, never from a guessed coordinate. A map with no
// nav spots falls back to where a merc is standing right now, outside the
// spawn room.
bool FindRenownExtractionOrigin(float origin[3])
{
    bool found = false;
    float bestScore = 0.0;
    for (int sample = 0; sample < RENOWN_EXTRACTION_SAMPLES; sample++)
    {
        float candidate[3];
        if (!FindRandomThreatSpawnOrigin(candidate))
        {
            break;
        }
        float nearest = GetRenownNearestMercDistance(candidate);
        float score = nearest < 0.0 ? 0.0 : FloatAbs(nearest - RENOWN_EXTRACTION_TRIP);
        if (!found || score < bestScore)
        {
            found = true;
            bestScore = score;
            origin[0] = candidate[0];
            origin[1] = candidate[1];
            origin[2] = candidate[2];
        }
    }
    if (found)
    {
        return true;
    }
    int first = GetRandomInt(1, MaxClients);
    for (int offset = 0; offset < MaxClients; offset++)
    {
        int client = ((first + offset - 1) % MaxClients) + 1;
        if (!IsRenownPlayer(client) || !IsPlayerAlive(client) || GetClientTeam(client) != view_as<int>(TFTeam_Red) || (GetEntityFlags(client) & FL_ONGROUND) == 0)
        {
            continue;
        }
        float position[3];
        GetClientAbsOrigin(client, position);
        // The same ground, spawn-room and hull checks as a nav spot, with
        // the merc who stands there left out of the hull check.
        if (FindRenownSafeSpawnCandidate(position, origin, client, 1.0))
        {
            return true;
        }
    }
    return false;
}

// False when no safe ground was found.
bool OpenRenownExtraction()
{
    float origin[3];
    if (!FindRenownExtractionOrigin(origin))
    {
        LogError("Renown extraction found no safe ground on %s", g_CurrentMap);
        RenownTrace("extraction_none", "no safe ground");
        return false;
    }
    RemoveRenownExtractionEntities();
    g_ExtractionOrigin[0] = origin[0];
    g_ExtractionOrigin[1] = origin[1];
    g_ExtractionOrigin[2] = origin[2];
    int window = GetConVarInt(g_CvarExtractionWindow);
    g_ExtractionOpen = true;
    g_ExtractionWavesSince = 0;
    g_ExtractionClosesAt = GetGameTime() + float(window);
    for (int client = 1; client <= MaxClients; client++)
    {
        g_ExtractionProgress[client] = 0.0;
        g_ExtractionMarkedUserId[client] = 0;
        g_ExtractionEmptyUserId[client] = 0;
    }

    int prop = CreateEntityByName("prop_dynamic_override");
    if (prop != -1)
    {
        DispatchKeyValue(prop, "targetname", RENOWN_EXTRACTION_TARGETNAME);
        DispatchKeyValue(prop, "model", RENOWN_EXTRACTION_MODEL);
        DispatchKeyValue(prop, "solid", "0");
        DispatchKeyValue(prop, "DefaultAnim", "running");
        if (DispatchSpawn(prop) && IsValidEntity(prop))
        {
            TeleportEntity(prop, origin, NULL_VECTOR, NULL_VECTOR);
            SetVariantString("running");
            AcceptEntityInput(prop, "SetAnimation");
            g_ExtractionProp = EntIndexToEntRef(prop);
            // An outline through walls, like a carried objective.
            g_ExtractionGlow = CreateRenownOutline(RENOWN_EXTRACTION_TARGETNAME, "219 164 65 255");
        }
        else if (IsValidEntity(prop))
        {
            AcceptEntityInput(prop, "Kill");
        }
    }
    int effect = CreateEntityByName("info_particle_system");
    if (effect != -1)
    {
        DispatchKeyValue(effect, "effect_name", RENOWN_EXTRACTION_PARTICLE);
        if (DispatchSpawn(effect) && IsValidEntity(effect))
        {
            TeleportEntity(effect, origin, NULL_VECTOR, NULL_VECTOR);
            ActivateEntity(effect);
            AcceptEntityInput(effect, "start");
            g_ExtractionEffect = EntIndexToEntRef(effect);
        }
        else if (IsValidEntity(effect))
        {
            AcceptEntityInput(effect, "Kill");
        }
    }

    RenownTrace("extraction_open", "x=%.0f y=%.0f z=%.0f seconds=%d", origin[0], origin[1], origin[2], window);
    EmitSoundToAll(RENOWN_EXTRACTION_SOUND_OPEN);
    RenownChatAll("{value}Extraction is open{reset} for %d seconds. Stand on the Teleporter to bank your haul.", window);
    char announcement[160];
    FormatEx(announcement, sizeof(announcement), "EXTRACTION OPEN\nThe Teleporter is live for %d seconds\nStand on it to bank your haul", window);
    ShowRenownAnnouncement(announcement);
    return true;
}

void RemoveRenownExtractionEntities()
{
    RemoveRenownEntityReference(g_ExtractionGlow);
    RemoveRenownEntityReference(g_ExtractionEffect);
    RemoveRenownEntityReference(g_ExtractionProp);
}

// The marker players see through walls: TF2's own training annotation, sent
// to one merc at a time.
void ShowRenownExtractionMarker(int client)
{
    float marker[3];
    marker[0] = g_ExtractionOrigin[0];
    marker[1] = g_ExtractionOrigin[1];
    marker[2] = g_ExtractionOrigin[2] + 72.0;
    ShowRenownWorldAnnotation(client, RENOWN_EXTRACTION_ANNOTATION_ID + client, marker, "Extraction", float(GetRenownExtractionSecondsLeft()));
}

void HideRenownExtractionMarker(int client)
{
    HideRenownWorldAnnotation(client, RENOWN_EXTRACTION_ANNOTATION_ID + client);
}

// Takes the Teleporter and its markers away. announce tells the server when
// the next one opens.
void CloseRenownExtraction(bool announce)
{
    if (!g_ExtractionOpen)
    {
        return;
    }
    RenownTrace("extraction_close", "");
    g_ExtractionOpen = false;
    RemoveRenownExtractionEntities();
    for (int client = 1; client <= MaxClients; client++)
    {
        // Every merc, marked or not: one who just respawned is between marks.
        if (IsClientInGame(client) && !IsFakeClient(client))
        {
            HideRenownExtractionMarker(client);
            if (g_ExtractionProgress[client] > 0.0)
            {
                PrintCenterText(client, "");
            }
        }
        g_ExtractionMarkedUserId[client] = 0;
        g_ExtractionProgress[client] = 0.0;
    }
    if (announce)
    {
        int waves = GetRenownExtractionWavesLeft();
        RenownChatAll("Extraction closed. The next Teleporter is %d wave%s away.", waves, waves == 1 ? "" : "s");
    }
}
