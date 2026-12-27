#if defined _RENOWN_REVIVES_TICK_INCLUDED
    #endinput
#endif
#define _RENOWN_REVIVES_TICK_INCLUDED

// Revives: the marker tick and the grave respawn timers.
// Included from revives.inc.

public Action Timer_ReviveMarkers(Handle timer)
{
    // Whoever was shown a revive line last tick and is not shown one in
    // this tick has it cleared (revives_hud.inc).
    BeginRenownReviveHud(RENOWN_REVIVE_HUD_GRAVE);
    TickRenownReviveMarkers();
    EndRenownReviveHud(RENOWN_REVIVE_HUD_GRAVE);
    return Plugin_Continue;
}

void TickRenownReviveMarkers()
{
    if (RenownModifierActive(Modifier_Hardcore))
    {
        // Markers made before Hardcore came on are removed with the list.
        for (int record = g_ReviveMarkers.Length - 1; record >= 0; record--)
        {
            int marker = EntRefToEntIndex(g_ReviveMarkers.Get(record, 0));
            EraseReviveMarkerRecord(record);
            if (marker != INVALID_ENT_REFERENCE && IsValidEntity(marker))
            {
                AcceptEntityInput(marker, "Kill");
            }
        }
        return;
    }
    EnsureRenownReviveNative();
    for (int record = g_ReviveMarkers.Length - 1; record >= 0; record--)
    {
        int markerRef = g_ReviveMarkers.Get(record, 0);
        int marker = EntRefToEntIndex(markerRef);
        if (marker == INVALID_ENT_REFERENCE || !IsValidEntity(marker))
        {
            EraseReviveMarkerRecord(record);
            continue;
        }

        int owner = g_ReviveMarkers.Get(record, 1);
        int propOwner = GetReviveMarkerOwner(marker);
        if (propOwner > 0)
        {
            owner = propOwner;
            g_ReviveMarkers.Set(record, owner, 1);
        }
        if (!IsRenownPlayer(owner) || IsPlayerAlive(owner))
        {
            EraseReviveMarkerRecord(record);
            continue;
        }

        float origin[3];
        GetEntPropVector(marker, Prop_Send, "m_vecOrigin", origin);
        int helpers[MAXPLAYERS + 1];
        int helperCount = CollectReviveHelpers(owner, origin, helpers, sizeof(helpers));
        if (helperCount == 0)
        {
            StopRenownRevivePrompt(owner);
            continue;
        }

        PromptRenownRevive(owner, marker);
        StartReviveBeam(record, marker, helpers[0]);

        float required = GetConVarFloat(g_CvarReviveSeconds);

        // Every helper contributes one native MvM marker-heal tick. This is the
        // same CTFReviveMarker path used by a Medic's medigun, so Valve owns the
        // marker health, screen fade, revive sound, teleport, and completion event.
        if (CanUseRenownReviveNative())
        {
            float markerMaxHealth = float(GetReviveMarkerMaxHealth(marker));
            if (markerMaxHealth > 0.0)
            {
                float healPerHelper = markerMaxHealth * GetRenownReviveShare(1, required, RENOWN_HEALTH_TICK);
                int nativeReviver = -1;
                bool nativeCompleted = false;
                bool nativeFailed = false;
                int healthBefore = GetReviveMarkerHealth(marker);
                float healGiven = 0.0;

                for (int index = 0; index < helperCount; index++)
                {
                    int helper = helpers[index];
                    if (!IsRenownPlayer(helper) || !IsPlayerAlive(helper))
                    {
                        continue;
                    }

                    // AddMarkerHealth does nothing without a reviver that
                    // resolves to a player.
                    if (!SetReviveMarkerReviver(marker, helper))
                    {
                        nativeFailed = true;
                        break;
                    }
                    SetReviveObserverTarget(owner, helper);
                    // Gauntlet's Field Medic revives faster (gauntlet_combat.inc).
                    float heal = healPerHelper * GetRenownGauntletReviveRate(helper);
                    SDKCall(g_RenownReviveAddMarkerHealth, marker, heal);
                    healGiven += heal;
                    nativeReviver = helper;

                    if (IsPlayerAlive(owner))
                    {
                        nativeCompleted = true;
                        break;
                    }
                }

                if (nativeCompleted)
                {
                    // Valve emitted one completion event for the final native
                    // reviver. Emit the same event for the other helpers so the
                    // shared-marker interaction keeps individual attribution.
                    for (int index = 0; index < helperCount; index++)
                    {
                        if (helpers[index] != nativeReviver)
                        {
                            EmitReviveCompleteEvent(helpers[index]);
                        }
                    }
                    // TF2 removes the marker inside AddMarkerHealth when the
                    // revive completes, and OnEntityDestroyed may already have
                    // dropped this record: look it up again by reference.
                    RemoveReviveMarkerRef(markerRef);
                    CleanupReviveMarker(owner, EntRefToEntIndex(markerRef), false);
                    OnRenownHaulRevived(owner);
                    NotifyRenownRevive(owner, helpers, helperCount);
                    continue;
                }
                // No handle to a helper who may leave stays behind.
                SetReviveMarkerReviver(marker, -1);
                if (!nativeFailed)
                {
                    // A whole point of heal that left the health as it was
                    // means TF2 ignored the call. A few of those in a row and
                    // the plugin fallback takes over, so a marker never sits
                    // at 1 health forever again.
                    if (healGiven >= 1.0 && GetReviveMarkerHealth(marker) <= healthBefore)
                    {
                        g_RenownReviveNativeStalls++;
                    }
                    else if (healGiven >= 1.0)
                    {
                        g_RenownReviveNativeStalls = 0;
                    }
                    if (g_RenownReviveNativeStalls < RENOWN_REVIVE_NATIVE_STALL_TICKS)
                    {
                        ShowRenownGraveReviveHud(owner, helpers, helperCount, GetReviveMarkerHealth(marker), GetReviveMarkerMaxHealth(marker));
                        continue;
                    }
                    DisableRenownReviveNative("CTFReviveMarker::AddMarkerHealth did not raise the marker health");
                }
                else
                {
                    DisableRenownReviveNative("could not set the CTFReviveMarker reviver handle");
                }
            }
        }

        // Safe fallback for servers without the bundled native signature:
        // advance the networked marker health and use the existing respawn path.
        float progress = view_as<float>(g_ReviveMarkers.Get(record, 2));
        int markerMax = GetReviveMarkerMaxHealth(marker);
        int markerHealth = GetReviveMarkerHealth(marker);
        if (markerMax <= 0)
        {
            markerMax = GetFallbackReviveMaxHealth(owner);
            SetReviveMarkerMaxHealth(marker, markerMax);
        }
        if (progress < float(markerHealth))
        {
            progress = float(markerHealth);
        }
        float helperRate = 0.0;
        for (int index = 0; index < helperCount; index++)
        {
            helperRate += GetRenownGauntletReviveRate(helpers[index]);
        }
        progress += float(markerMax) * GetRenownReviveShare(1, required, RENOWN_HEALTH_TICK) * helperRate;
        if (progress >= float(markerMax))
        {
            SetReviveMarkerHealth(marker, markerMax);
            EraseReviveMarkerRecord(record);
            RevivePlayerAtMarker(owner, marker, helpers, helperCount);
            continue;
        }

        g_ReviveMarkers.Set(record, view_as<int>(progress), 2);
        SetReviveMarkerHealth(marker, RoundToFloor(progress));
        ShowRenownGraveReviveHud(owner, helpers, helperCount, RoundToFloor(progress), markerMax);
    }
}

public Action Timer_EnsureReviveMarker(Handle timer, any userid)
{
    int client = GetClientOfUserId(userid);
    if (!RenownModifierActive(Modifier_Hardcore) && IsRenownPlayer(client) && !IsPlayerAlive(client) && FindReviveMarkerForOwner(client) == -1)
    {
        CreateReviveMarker(client);
    }
    return Plugin_Stop;
}

// Field Respawn: a merc who respawns comes back where they fell instead of
// at base, with a moment of cover. Always on in endless survival (a plain
// Expedition, #88), else the Expedition modifier field_respawn. The spot
// must have ground under it, room to stand, and no spawn room or
// trigger_hurt (a pit, a grinder), else the merc stays at base.
#define RENOWN_FIELD_RESPAWN_COVER 2.0

bool IsRenownFieldRespawnOn()
{
    return g_Mode == Mode_Expedition && (IsRenownEndlessRun() || RenownModifierActive(Modifier_FieldRespawn));
}

public Action Timer_TeleportSpawnToGrave(Handle timer, any userid)
{
    int client = GetClientOfUserId(userid);
    if (!IsRenownFieldRespawnOn() || !IsRenownPlayer(client) || !IsPlayerAlive(client) || !g_RespawnAtGrave[client])
    {
        return Plugin_Stop;
    }
    g_RespawnAtGrave[client] = false;
    float spot[3];
    if (!FindRenownFieldRespawnSpot(client, spot))
    {
        RenownTrace("field_respawn_base", "client=%d", client);
        // At the base still, a merc goes on to a random spot (merc_spawns.inc).
        if (!IsRenownMercSpawnRun())
        {
            PrintHintText(client, "No safe spot where you fell: back at base");
        }
        return Plugin_Stop;
    }
    float still[3];
    TeleportEntity(client, spot, NULL_VECTOR, still);
    TF2_AddCondition(client, TFCond_UberchargedHidden, RENOWN_FIELD_RESPAWN_COVER);
    PrintHintText(client, "Back where you fell");
    return Plugin_Stop;
}

bool FindRenownFieldRespawnSpot(int client, float spot[3])
{
    float scale = GetEntPropFloat(client, Prop_Send, "m_flModelScale");
    if (!FindRenownSafeSpawnCandidate(g_GraveOrigins[client], spot, client, scale, true))
    {
        return false;
    }
    float hullMins[3] = { -24.0, -24.0, 0.0 };
    float hullMaxs[3] = { 24.0, 24.0, 82.0 };
    return !IsRenownPositionInside("trigger_hurt", spot, hullMins, hullMaxs);
}
