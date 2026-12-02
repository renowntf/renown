#if defined _RENOWN_EVENTS_INCLUDED
    #endinput
#endif
#define _RENOWN_EVENTS_INCLUDED

void HandleRenownGameEvent(Event event, const char[] name)
{
    // The robot log reads the same events, before the stats below count them.
    HandleRenownRobotEvent(event, name);
    if (StrEqual(name, "player_spawn", false))
    {
        EventPlayerSpawn(event);
        return;
    }
    if (StrEqual(name, "player_death", false))
    {
        EventPlayerDeath(event);
        return;
    }
    if (StrEqual(name, "player_hurt", false))
    {
        EventPlayerHurt(event);
        return;
    }
    if (StrEqual(name, "player_healed", false) || StrEqual(name, "building_healed", false))
    {
        EventPlayerHealed(event);
        return;
    }
    if (StrEqual(name, "mvm_pickup_currency", false))
    {
        EventMvmPickupCurrency(event);
        return;
    }
    if (StrEqual(name, "mvm_sniper_headshot_currency", false))
    {
        AddStat(ResolveEventClient(event, "player"), Stat_Headshots, 1);
        return;
    }
    if (StrEqual(name, "mvm_kill_robot_delivering_bomb", false) || StrEqual(name, "mvm_bomb_carrier_killed", false))
    {
        int client = ResolveEventClient(event, "player");
        AddStat(client, Stat_RobotsKilled, 1);
        AddStat(client, Stat_Kills, 1);
        return;
    }
    if (StrEqual(name, "object_destroyed", false))
    {
        int client = ResolveEventClient(event, "attacker");
        if (client == -1) client = ResolveEventClient(event, "userid");
        AddStat(client, Stat_BuildingsDestroyed, 1);
        return;
    }
    if (StrEqual(name, "player_builtobject", false) || StrEqual(name, "object_spawned", false))
    {
        int client = ResolveEventClient(event, "userid");
        if (client == -1) client = ResolveEventClient(event, "builderid");
        AddStat(client, Stat_BuildingsBuilt, 1);
        return;
    }
    if (StrEqual(name, "teamplay_point_captured", false) || StrEqual(name, "ctf_flag_captured", false))
    {
        int client = ResolveEventClient(event, "capper");
        if (client == -1) client = ResolveEventClient(event, "player");
        AddStat(client, Stat_Captures, 1);
        return;
    }
    if (StrEqual(name, "mvm_wave_complete", false) || StrEqual(name, "mvm_adv_wave_complete_no_gates", false))
    {
        EventMvmWaveComplete();
        return;
    }
    if (StrEqual(name, "mvm_begin_wave", false))
    {
        EventMvmBeginWave(event);
        return;
    }
    if (StrEqual(name, "mvm_mission_complete", false))
    {
        FinishRenownRun(true);
        OnRenownPlaylistRunEnded();
        return;
    }
    if (StrEqual(name, "mvm_wave_failed", false))
    {
        // TF2 respawns everyone when it resets the wave.
        ReleaseRenownHardcoreLock(false);
        OnRenownLiveWaveFailed();
        // Before FinishRenownRun, so the timer says why it stopped.
        OnRenownTimerWaveFailed();
        FinishRenownRun(false);
        // An Expedition has no checkpoint: a wipe ends the run. A Mission
        // retries the wave, so it keeps the map.
        if (g_Mode == Mode_Expedition)
        {
            OnRenownPlaylistRunEnded();
        }
        return;
    }
    if (StrEqual(name, "mvm_bomb_reset_by_player", false) || StrEqual(name, "mvm_bomb_deploy_reset_by_player", false))
    {
        int client = ResolveEventClient(event, "player");
        AddStat(client, Stat_BombResets, 1);
        return;
    }
    if (StrEqual(name, "mvm_tank_destroyed_by_players", false))
    {
        int client = ResolveEventClient(event, "player");
        AddStat(client, Stat_TanksDestroyed, 1);
        return;
    }
    if (StrEqual(name, "mvm_sentrybuster_killed", false))
    {
        int client = ResolveEventClient(event, "player");
        AddStat(client, Stat_SentryBustersDestroyed, 1);
        return;
    }
    if (StrEqual(name, "revive_player_complete", false))
    {
        int helper = event.GetInt("entindex", 0);
        if (helper < 1 || helper > MaxClients || !IsClientInGame(helper))
        {
            helper = ResolveEventClient(event, "userid");
        }
        AddStat(helper, Stat_Revives, 1);
        return;
    }
}

void EventPlayerSpawn(Event event)
{
    int client = GetClientOfUserId(event.GetInt("userid"));
    if (client < 1 || client > MaxClients || !IsClientInGame(client))
    {
        return;
    }
    g_LastDamageTime[client] = GetGameTime();
    if (IsFakeClient(client) && GetClientTeam(client) == view_as<int>(TFTeam_Blue))
    {
        HandleExistingBotSpawn(client);
    }
    else if (IsRenownPlayer(client))
    {
        if (g_Mode == Mode_Expedition)
        {
            ApplyExpeditionAmmoRegen(client);
            QueueExpeditionAutoReady(client);
        }
        if (g_Mode == Mode_Expedition && g_RespawnAtGrave[client])
        {
            CreateTimer(0.05, Timer_TeleportSpawnToGrave, GetClientUserId(client), TIMER_FLAG_NO_MAPCHANGE);
        }
        OnRenownHaulSpawn(client);
        ApplyEnemyHealthVision(client);
        QueueRenownWeaponImprintApplication(client);
        QueueRenownGreeting(client);
        QueueRenownPlaylistNotice(client);
        // Blitz: if TF2 reset the mission to wave 1 while the server sat
        // empty, move it back to the playlist's start wave.
        TryRenownPlaylistStartWaveJump();
    }
}

#define RENOWN_GREETING_DELAY 4.0

// Keyed by user ID, which survives a map change but not a reconnect, so the
// greeting comes once per connection.
int g_RenownGreetedUserId[MAXPLAYERS + 1];
int g_RenownGreetPendingUserId[MAXPLAYERS + 1];

void QueueRenownGreeting(int client)
{
    if (!IsRenownPlayer(client) || GetClientTeam(client) < view_as<int>(TFTeam_Red))
    {
        return;
    }
    int userId = GetClientUserId(client);
    if (g_RenownGreetedUserId[client] == userId || g_RenownGreetPendingUserId[client] == userId)
    {
        return;
    }
    g_RenownGreetPendingUserId[client] = userId;
    CreateTimer(RENOWN_GREETING_DELAY, Timer_RenownGreeting, userId, TIMER_FLAG_NO_MAPCHANGE);
}

public Action Timer_RenownGreeting(Handle timer, any userId)
{
    int client = GetClientOfUserId(userId);
    if (client < 1 || client > MaxClients || g_RenownGreetPendingUserId[client] != userId)
    {
        return Plugin_Stop;
    }
    g_RenownGreetPendingUserId[client] = 0;
    if (!IsRenownPlayer(client))
    {
        return Plugin_Stop;
    }
    g_RenownGreetedUserId[client] = userId;
    RenownChat(client, "This is {value}Renown{reset}: co-op MvM where your career, contracts and tokens carry over. Type {value}!renown{reset} for the menu.");
    return Plugin_Stop;
}

void EventPlayerDeath(Event event)
{
    int victim = GetClientOfUserId(event.GetInt("userid"));
    int attacker = ResolveEventClient(event, "attacker");
    if (victim < 1 || victim > MaxClients)
    {
        return;
    }

    HandleObjectiveBotKill(attacker, event);
    int deathFlags = event.GetInt("death_flags");
    ApplyRenownBloodlustKill(attacker, victim, deathFlags);
    if (IsThreatClient(victim))
    {
        RenownTier tier = GetThreatTier(victim);
        if (IsRenownPlayer(attacker))
        {
            AddStat(attacker, Stat_Kills, 1);
            AddStat(attacker, Stat_RobotsKilled, 1);
            if (tier >= Tier_Commando)
            {
                AddStat(attacker, Stat_GiantsKilled, 1);
            }
        }
        int assister = ResolveEventClient(event, "assister");
        if (IsRenownPlayer(assister) && assister != attacker)
        {
            AddStat(assister, Stat_Assists, 1);
        }
        DropBotLoot(victim, tier);
        g_BotTier[victim] = -1;
        return;
    }

    if (IsRenownPlayer(victim))
    {
        AddStat(victim, Stat_Deaths, 1);
        OnRenownHaulDeath(victim, deathFlags);
        if (RenownModifierActive(Modifier_Hardcore))
        {
            // No grave and no revive marker: the merc is out until the wave
            // ends. A Dead Ringer feign is not a death.
            g_RespawnAtGrave[victim] = false;
            if ((deathFlags & RENOWN_DEATHFLAG_DEADRINGER) == 0)
            {
                OnRenownHardcoreDeath(victim);
            }
        }
        else
        {
            if (g_Mode == Mode_Expedition)
            {
                GetClientAbsOrigin(victim, g_GraveOrigins[victim]);
                g_GraveOrigins[victim][2] += 8.0;
                g_RespawnAtGrave[victim] = true;
            }
            CreateTimer(0.2, Timer_EnsureReviveMarker, GetClientUserId(victim), TIMER_FLAG_NO_MAPCHANGE);
        }
    }
    if (IsObjectiveBot(victim))
    {
        HandleObjectiveBotDeath(victim);
    }
}

void EventPlayerHurt(Event event)
{
    int victim = GetClientOfUserId(event.GetInt("userid"));
    int attacker = ResolveEventClient(event, "attacker");
    int damage = event.GetInt("damageamount", event.GetInt("damage", 0));
    if (damage < 1)
    {
        damage = 1;
    }
    if (IsThreatClient(victim) && IsRenownPlayer(attacker))
    {
        AddStat(attacker, Stat_Damage, damage);
        if (GetThreatTier(victim) >= Tier_Commando)
        {
            AddStat(attacker, Stat_BossDamage, damage);
        }
    }
    if (IsRenownPlayer(victim))
    {
        AddStat(victim, Stat_DamageTaken, damage);
        g_LastDamageTime[victim] = GetGameTime();
    }
}

void EventPlayerHealed(Event event)
{
    int healer = ResolveEventClient(event, "healer");
    int amount = event.GetInt("amount", 0);
    if (amount > 0)
    {
        AddStat(healer, Stat_Healing, amount);
    }
}

void EventMvmPickupCurrency(Event event)
{
    int picker = ResolveEventClient(event, "player");
    int currency = event.GetInt("currency", 0);
    if (!IsRenownPlayer(picker) || currency <= 0)
    {
        return;
    }

    // MvM credit XP is picker-only. Teammates receive a separate 10% support XP
    // record, while the creditsCollected stat remains exclusive to the picker.
    AddStat(picker, Stat_CreditsCollected, currency);
    // Before the XP, so the XP hint already shows the new haul.
    AddRenownHaul(picker, currency);
    AddPlayerXp(picker, currency);
    int support = ApplyRenownPlaylistXpMultiplier(RoundToFloor(float(currency) * 0.10));
    for (int client = 1; client <= MaxClients; client++)
    {
        if (client == picker || !IsRenownPlayer(client) || !IsPlayerAlive(client) || GetClientTeam(client) != GetClientTeam(picker))
        {
            continue;
        }
        AddTeamSupportXp(client, support);
    }
}

void EventMvmBeginWave(Event event)
{
    g_RunActive = true;
    if (g_Mode == Mode_Expedition)
    {
        DisableExpeditionBombObjective();
    }
    RefreshRenownMvmContext();
    char configuredMission[RENOWN_MAX_RUN_MISSION];
    GetConVarString(g_CvarMissionId, configuredMission, sizeof(configuredMission));
    if (StrEqual(configuredMission, "auto", false) || configuredMission[0] == '\0')
    {
        ResolveRenownMission(g_CurrentMission, sizeof(g_CurrentMission));
        SanitizeRunIdentifier(g_CurrentMission, sizeof(g_CurrentMission));
    }
    // RefreshRenownMvmContext read the 1-based wave from the objective
    // resource. The event only has the 0-based wave_index, so it is the
    // fallback for when that resource is missing.
    if (ReadRenownMvmCurrentWave() < 1)
    {
        int waveIndex = event.GetInt("wave_index", -1);
        if (waveIndex >= 0)
        {
            g_Wave = waveIndex + 1;
        }
    }
    if (g_Wave < 1)
    {
        g_Wave = g_RunBestWave + 1;
    }
    if (g_Wave > g_RunBestWave)
    {
        g_RunBestWave = g_Wave;
    }
    g_WaveStartedAt = GetGameTime();
    PlayRenownWaveStartSound();
    char waveAnnouncement[128];
    FormatEx(waveAnnouncement, sizeof(waveAnnouncement), "WAVE %d INCOMING\nPick up credits for XP\nWatch for tiered arrivals", g_Wave);
    ShowRenownAnnouncement(waveAnnouncement);
    AnnounceRenownPlaylistWave();
    // After the wave announcements: an opening Teleporter is the news.
    OnRenownExtractionWaveStarted();
    OnRenownLiveWaveStarted(g_Wave);
    // Starts the run timer when this is the route's first wave.
    OnRenownTimerWaveStarted(g_Wave);
}

void EventMvmWaveComplete()
{
    // Hardcore: everyone who went down this wave comes back now.
    ReleaseRenownHardcoreLock(true);
    RefreshRenownMvmContext();
    if (g_Wave < 1)
    {
        g_Wave = g_RunBestWave + 1;
    }
    if (g_Wave > g_RunBestWave)
    {
        g_RunBestWave = g_Wave;
    }
    for (int client = 1; client <= MaxClients; client++)
    {
        if (IsRenownPlayer(client))
        {
            AddStat(client, Stat_WavesCleared, 1);
            if (g_Wave > g_Stats[client][Stat_BestWave])
            {
                g_Stats[client][Stat_BestWave] = g_Wave;
            }
        }
    }
    int completedWave = g_Wave;
    int completedWaveStars = 0;
    if (completedWave >= 1 && completedWave <= RENOWN_MAX_WAVE_RECORDS)
    {
        int waveDuration = RoundToFloor(GetGameTime() - g_WaveStartedAt);
        completedWaveStars = CalculateWaveStars(waveDuration, true);
        g_WaveStars[completedWave - 1] = completedWaveStars;
    }
    OnRenownLiveWaveCleared(completedWave);
    // The split, before the run is closed on the last wave.
    OnRenownTimerWaveCleared();
    if (!(g_Mode == Mode_Rift && g_Wave >= GetRenownTotalWaves()))
    {
        PlayRenownWaveCompleteSound(false);
    }
    char waveClearAnnouncement[128];
    FormatEx(waveClearAnnouncement, sizeof(waveClearAnnouncement), "WAVE %d CLEAR\n%d stars recorded\nNext wave is preparing", completedWave, completedWaveStars);
    ShowRenownAnnouncement(waveClearAnnouncement);
    if (g_Mode == Mode_Rift && g_Wave >= GetRenownTotalWaves())
    {
        FinishRenownRun(true);
        OnRenownPlaylistRunEnded();
    }
    else if (g_Mode == Mode_Expedition)
    {
        // After the wave-clear announcement: a called-in Teleporter is the news.
        OnRenownExtractionWaveCleared(completedWave);
        QueueExpeditionAutoReadyAll();
        StartNextThreatWave();
    }
}

int ResolveEventClient(Event event, const char[] field)
{
    int raw = event.GetInt(field, 0);
    int client = GetClientOfUserId(raw);
    if (client >= 1 && client <= MaxClients && IsClientInGame(client))
    {
        return client;
    }
    if (raw >= 1 && raw <= MaxClients && IsClientInGame(raw))
    {
        return raw;
    }
    return -1;
}

void ApplyEnemyHealthVision(int client)
{
#if defined _tf2attributes_included
    for (int slot = 0; slot < 3; slot++)
    {
        int weapon = GetPlayerWeaponSlot(client, slot);
        if (weapon > MaxClients && IsValidEntity(weapon))
        {
            // Use the schema definition index; the human-readable description
            // is not a valid TF2Attributes lookup name.
            TF2Attrib_SetByDefIndex(weapon, RENOWN_ENEMY_HEALTH_ATTRIBUTE, 1.0);
        }
    }
#endif
}
