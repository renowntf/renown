#if defined _RENOWN_EXTRACTION_RUN_INCLUDED
    #endinput
#endif
#define _RENOWN_EXTRACTION_RUN_INCLUDED

// Extraction: the tick, extracting and banking, and hauls through deaths and the run end.
// Included from extraction.inc.

// Runs every RENOWN_HEALTH_TICK seconds beside the Expedition rules.
void TickRenownExtraction()
{
    if (!g_ExtractionOpen)
    {
        return;
    }
    if (!IsRenownExtractionActive() || !g_RunActive)
    {
        CloseRenownExtraction(false);
        return;
    }
    if (GetGameTime() >= g_ExtractionClosesAt)
    {
        CloseRenownExtraction(true);
        return;
    }
    float required = GetConVarFloat(g_CvarExtractionSeconds);
    if (required < RENOWN_HEALTH_TICK)
    {
        required = RENOWN_HEALTH_TICK;
    }
    for (int client = 1; client <= MaxClients; client++)
    {
        if (!IsRenownPlayer(client) || GetClientTeam(client) != RenownMercTeam())
        {
            continue;
        }
        int userId = GetClientUserId(client);
        if (g_ExtractionMarkedUserId[client] != userId)
        {
            // Also reaches a merc who joined after the Teleporter opened.
            g_ExtractionMarkedUserId[client] = userId;
            g_ExtractionProgress[client] = 0.0;
            ShowRenownExtractionMarker(client);
        }
        bool standing = false;
        if (IsPlayerAlive(client))
        {
            float position[3];
            GetClientAbsOrigin(client, position);
            float dx = position[0] - g_ExtractionOrigin[0];
            float dy = position[1] - g_ExtractionOrigin[1];
            float dz = position[2] - g_ExtractionOrigin[2];
            standing = dx * dx + dy * dy <= RENOWN_EXTRACTION_RADIUS * RENOWN_EXTRACTION_RADIUS && FloatAbs(dz) <= RENOWN_EXTRACTION_HEIGHT;
        }
        if (!standing)
        {
            if (g_ExtractionProgress[client] > 0.0)
            {
                g_ExtractionProgress[client] = 0.0;
                PrintCenterText(client, "");
            }
            continue;
        }
        if (g_Haul[client] <= 0)
        {
            if (g_ExtractionEmptyUserId[client] != userId)
            {
                g_ExtractionEmptyUserId[client] = userId;
                PrintCenterText(client, "No haul to bank yet");
            }
            continue;
        }
        g_ExtractionProgress[client] += RENOWN_HEALTH_TICK;
        if (g_ExtractionProgress[client] >= required)
        {
            ExtractRenownPlayer(client);
            // The last merc may have just left with the Teleporter still
            // open; it stays open for the others until the time is up.
            continue;
        }
        int percent = RoundToFloor(g_ExtractionProgress[client] * 100.0 / required);
        PrintCenterText(client, "Extracting %d%%", percent);
    }
}

// The merc takes the Teleporter home: the haul becomes XP for good.
void ExtractRenownPlayer(int client)
{
    int haul = g_Haul[client];
    int depth = g_HaulDepth[client];
    g_Haul[client] = 0;
    g_HaulDepth[client] = 0;
    g_HaulDowned[client] = false;
    g_ExtractionProgress[client] = 0.0;
    if (haul <= 0 || !IsRenownPlayer(client) || !g_StateLoaded[client])
    {
        return;
    }
    BankRenownHaul(client, haul);
    AdvanceRenownExtractionContracts(client, haul);

    // Leave through the Teleporter and come back at base.
    float origin[3];
    GetClientAbsOrigin(client, origin);
    AddStat(client, Stat_Extractions, 1);
    SpawnRenownExtractionFlash(origin);
    EmitSoundToAll(RENOWN_EXTRACTION_SOUND_SEND, client);
    g_RespawnAtGrave[client] = false;
    TF2_RespawnPlayer(client);

    char name[MAX_NAME_LENGTH];
    GetClientName(client, name, sizeof(name));
    if (IsRenownOneWaveRun())
    {
        RenownChatAll("{value}%s{reset} extracted with {xp}%d XP{reset}", name, haul);
    }
    else
    {
        RenownChatAll("{value}%s{reset} extracted with {xp}%d XP{reset}, wave %d", name, haul, depth);
    }
    PrintCenterText(client, "Haul banked: +%d XP", haul);
    RenownPlayClientSound(client, RENOWN_EXTRACTION_SOUND_BANKED);
    SavePlayerState(client);
    SyncPlayer(client);
}

// The haul becomes career and season XP, and goes into the record.
void BankRenownHaul(int client, int haul)
{
    RenownTrace("haul_bank", "client=%d haul=%d", client, haul);
    GrantRenownXp(client, haul);
    AddStat(client, Stat_HaulBanked, haul);
    if (haul > g_Stats[client][Stat_BestHaul])
    {
        g_Stats[client][Stat_BestHaul] = haul;
    }
}

void SpawnRenownExtractionFlash(const float origin[3])
{
    int particle = CreateEntityByName("info_particle_system");
    if (particle == -1)
    {
        return;
    }
    DispatchKeyValue(particle, "effect_name", RENOWN_EXTRACTION_SENT_PARTICLE);
    if (!DispatchSpawn(particle) || !IsValidEntity(particle))
    {
        if (IsValidEntity(particle))
        {
            AcceptEntityInput(particle, "Kill");
        }
        return;
    }
    TeleportEntity(particle, origin, NULL_VECTOR, NULL_VECTOR);
    ActivateEntity(particle);
    AcceptEntityInput(particle, "start");
    CreateTimer(2.0, Timer_RemoveEntity, EntIndexToEntRef(particle), TIMER_FLAG_NO_MAPCHANGE);
}

// Contracts can ask for extractions: event "renown_extraction". The amount
// field "haul" counts the XP taken out; without it one extraction counts 1.
void AdvanceRenownExtractionContracts(int client, int haul)
{
    for (int contract = 0; contract < g_ContractCount; contract++)
    {
        if (!StrEqual(g_ContractEvent[contract], "renown_extraction", false) || !MatchesText(GetModeName(), g_ContractMode[contract]) || !MatchesText(g_CurrentMap, g_ContractMap[contract]))
        {
            continue;
        }
        ApplyContractProgress(client, contract, StrEqual(g_ContractAmountField[contract], "haul", false) ? haul : 1);
    }
}

// A merc went down. The haul is in doubt until they are back on their feet.
void OnRenownHaulDeath(int client, int deathFlags)
{
    if (!IsRenownExtractionActive() || client < 1 || client > MaxClients || g_Haul[client] <= 0 || (deathFlags & RENOWN_DEATHFLAG_DEADRINGER) != 0)
    {
        return;
    }
    g_HaulDowned[client] = true;
    g_ExtractionProgress[client] = 0.0;
    if (RenownModifierActive(Modifier_Hardcore))
    {
        PrintHintText(client, "Down with %d XP of haul\nHardcore: no revive, half of it is gone", g_Haul[client]);
    }
    else
    {
        PrintHintText(client, "Down with %d XP of haul\nA revive saves all of it", g_Haul[client]);
    }
}

// One of the plugin's own revive paths brought this merc back.
void OnRenownHaulRevived(int client)
{
    if (client >= 1 && client <= MaxClients)
    {
        g_HaulRevivedTick[client] = GetGameTickCount();
    }
}

// The robots took the wave: it only restarts, and the restart puts everyone
// back up. That is no respawn without a revive, so no haul is charged (#465).
// The restart also takes the open Teleporter's model away, and nothing shoots
// back until the wave starts: it opens again with the wave.
void OnRenownHaulWaveLost()
{
    for (int client = 1; client <= MaxClients; client++)
    {
        g_HaulDowned[client] = false;
    }
    if (g_ExtractionOpen)
    {
        CloseRenownExtraction(false);
        g_ExtractionPending = true;
    }
}

void OnRenownHaulSpawn(int client)
{
    if (client < 1 || client > MaxClients)
    {
        return;
    }
    // The game client drops its annotations when it respawns, so the next
    // tick sends the Teleporter marker again.
    g_ExtractionMarkedUserId[client] = 0;
    if (!g_HaulDowned[client])
    {
        return;
    }
    // One frame later a revived merc stands at the grave, and a merc who
    // respawned is still in the spawn room.
    RequestFrame(Frame_SettleRenownHaul, GetClientUserId(client));
}

public void Frame_SettleRenownHaul(any userId)
{
    int client = GetClientOfUserId(userId);
    if (client < 1 || client > MaxClients || !g_HaulDowned[client])
    {
        return;
    }
    g_HaulDowned[client] = false;
    if (!IsRenownPlayer(client) || g_Haul[client] <= 0)
    {
        return;
    }
    bool revived = GetGameTickCount() - g_HaulRevivedTick[client] <= 3;
    if (!revived && IsPlayerAlive(client))
    {
        // A Medic's own revive does not pass through this plugin. The
        // marker drops straight down from where the merc died, so only
        // the distance along the ground counts.
        float position[3];
        GetClientAbsOrigin(client, position);
        float dx = position[0] - g_GraveOrigins[client][0];
        float dy = position[1] - g_GraveOrigins[client][1];
        revived = dx * dx + dy * dy <= RENOWN_HAUL_REVIVE_DISTANCE * RENOWN_HAUL_REVIVE_DISTANCE;
    }
    if (revived)
    {
        return;
    }
    int lost = g_Haul[client] * RENOWN_HAUL_DEATH_LOSS_PERCENT / 100;
    if (lost < 1)
    {
        lost = 1;
    }
    g_Haul[client] -= lost;
    RenownChat(client, "{error}No revive{reset}, lost %d XP, {xp}%d XP{reset} left", lost, g_Haul[client]);
    RenownPlayClientSound(client, RENOWN_EXTRACTION_SOUND_LOST);
}

// The run is over. A run that was won pays every haul out; after a wipe or a
// restart what nobody took out is gone.
void OnRenownExtractionRunEnded(bool won)
{
    CloseRenownExtraction(false);
    g_ExtractionPending = false;
    g_ExtractionWavesSince = 0;
    for (int client = 1; client <= MaxClients; client++)
    {
        int haul = g_Haul[client];
        g_Haul[client] = 0;
        g_HaulDepth[client] = 0;
        g_HaulDowned[client] = false;
        if (haul <= 0 || !IsRenownPlayer(client))
        {
            continue;
        }
        if (won && g_StateLoaded[client])
        {
            BankRenownHaul(client, haul);
            RenownChat(client, "Run won, haul banked: {xp}+%d XP{reset}", haul);
            RenownPlayClientSound(client, RENOWN_EXTRACTION_SOUND_BANKED);
            continue;
        }
        RenownChat(client, "{error}Run ended before you extracted{reset}, %d XP lost", haul);
        RenownPlayClientSound(client, RENOWN_EXTRACTION_SOUND_LOST);
    }
}
