#if defined _RENOWN_TIERS_INCLUDED
    #endinput
#endif
#define _RENOWN_TIERS_INCLUDED

void StartRenownRun()
{
    // A run can be started over without the old one ending first.
    OnRenownExtractionRunEnded(false);
    VoidRenownTimer("the run was restarted", true);
    g_RunActive = true;
    g_Wave = 0;
    g_TotalWaves = 0;
    g_RunBestWave = 0;
    g_RunCompleted = false;
    g_RunStars = 0;
    g_RunDucks = 0;
    for (int index = 0; index < RENOWN_MAX_WAVE_RECORDS; index++)
    {
        g_WaveStars[index] = 0;
    }
    g_RunStartedAt = GetGameTime();
    g_WaveStartedAt = g_RunStartedAt;
    char configuredMission[RENOWN_MAX_RUN_MISSION];
    GetConVarString(g_CvarMissionId, configuredMission, sizeof(configuredMission));
    if (StrEqual(configuredMission, "auto", false) || configuredMission[0] == '\0')
    {
        ResolveRenownMission(g_CurrentMission, sizeof(g_CurrentMission));
    }
    else
    {
        strcopy(g_CurrentMission, sizeof(g_CurrentMission), configuredMission);
    }
    SanitizeRunIdentifier(g_CurrentMission, sizeof(g_CurrentMission));
    FormatEx(g_RunId, sizeof(g_RunId), "%s-%d", g_CurrentMap, GetTime());
    OnRenownLiveRunStarted();
    g_CustomThreatLoop = g_Mode == Mode_Expedition && !IsRenownMvmRuntime();

    if (g_Mode == Mode_Expedition)
    {
        StartTeamObjectives();
        DisableExpeditionBombObjective();
        if (g_CvarMvmEndless != null && IsRenownMvmRuntime())
        {
            SetConVarInt(g_CvarMvmEndless, 1);
        }
    }
    else
    {
        StopTeamObjectives();
    }
    StartNextThreatWave();
    RenownChatAll("%s started on {value}%s{reset}. Robots can arrive at higher tiers. Type !renown for the menu.", GetModeDisplayName(), g_CurrentMap);
    char startAnnouncement[192];
    FormatEx(startAnnouncement, sizeof(startAnnouncement), "%s ONLINE\nMap: %s\nExisting MvM bots can roll tiered variants", GetModeDisplayName(), g_CurrentMap);
    ShowRenownAnnouncement(startAnnouncement);
}

void SanitizeRunIdentifier(char[] value, int maxlen)
{
    for (int index = 0; index < maxlen && value[index] != '\0'; index++)
    {
        char current = value[index];
        if ((current < 'a' || current > 'z') && (current < 'A' || current > 'Z') && (current < '0' || current > '9') && current != '_' && current != '-')
        {
            value[index] = '-';
        }
    }
}

void StartNextThreatWave()
{
    g_Wave++;
    if (g_Wave > g_RunBestWave)
    {
        g_RunBestWave = g_Wave;
    }
    StartThreatWave(g_Wave);
}

void StartThreatWave(int wave)
{
    if (wave < 1)
    {
        return;
    }
    g_Wave = wave;
    g_RunBestWave = wave > g_RunBestWave ? wave : g_RunBestWave;
    // The MvM population director owns bot creation. Renown only decorates an
    // existing robot when its player_spawn event arrives; it never creates a
    // fake replacement that could bypass the map's population and nav logic.
}

public Action Timer_SpawnThreat(Handle timer)
{
    return Plugin_Stop;
}

public Action Timer_NextThreatWave(Handle timer)
{
    if (g_CustomThreatLoop && g_RunActive)
    {
        StartNextThreatWave();
    }
    return Plugin_Stop;
}

void HandleExistingBotSpawn(int client)
{
    if (!g_RunActive || !IsClientInGame(client) || !IsFakeClient(client) || GetClientTeam(client) != view_as<int>(TFTeam_Blue))
    {
        return;
    }

    RenownTier tier = ApplyRenownEliteSurge(GetRandomTier());
    ApplyThreatVariant(client, tier);
    AnnounceRenownHighTierThreat(client, tier);
    CreateTimer(0.05, Timer_RandomizeThreatSpawn, GetClientUserId(client), TIMER_FLAG_NO_MAPCHANGE);
}

#define RENOWN_THREAT_NOTICE_INTERVAL 10.0

char g_RenownTierLabels[Tier_Count][] = { "Civilian", "Freelance", "Mercenary", "Commando", "Assassin", "Elite" };
// Indexed by TFClassType.
char g_RenownThreatClassLabels[10][] = { "robot", "Scout", "Sniper", "Soldier", "Demoman", "Medic", "Heavy", "Pyro", "Spy", "Engineer" };
float g_RenownNextThreatNoticeAt;

// Assassin and Elite arrivals get one chat line in their tier color, at most
// one every RENOWN_THREAT_NOTICE_INTERVAL seconds for the whole server.
void AnnounceRenownHighTierThreat(int bot, RenownTier tier)
{
    if (tier < Tier_Assassin || tier >= Tier_Count || bot < 1 || bot > MaxClients || !IsClientInGame(bot))
    {
        return;
    }
    float now = GetGameTime();
    // A value further ahead than one interval is left over from an earlier
    // map (game time restarts on map change), so it does not block.
    if (now < g_RenownNextThreatNoticeAt && g_RenownNextThreatNoticeAt - now <= RENOWN_THREAT_NOTICE_INTERVAL)
    {
        return;
    }
    g_RenownNextThreatNoticeAt = now + RENOWN_THREAT_NOTICE_INTERVAL;
    int classIndex = view_as<int>(TF2_GetPlayerClass(bot));
    if (classIndex < 0 || classIndex >= sizeof(g_RenownThreatClassLabels))
    {
        classIndex = 0;
    }
    int color = (g_TierColors[tier][0] << 16) | (g_TierColors[tier][1] << 8) | g_TierColors[tier][2];
    RenownChatAll("\x07%06X%s %s{reset} incoming with %.1fx health.", color, g_RenownTierLabels[tier], g_RenownThreatClassLabels[classIndex], g_TierHealth[tier]);
}

void ApplyThreatVariant(int client, RenownTier tier)
{
    if (tier < Tier_Civilian || tier >= Tier_Count || !IsClientInGame(client) || !IsFakeClient(client))
    {
        return;
    }

    g_BotTier[client] = tier;
    SetEntPropFloat(client, Prop_Send, "m_flModelScale", g_TierScale[tier]);
    int maxHealth = g_BotBaseHealth[client];
    if (maxHealth < 1 && HasEntProp(client, Prop_Data, "m_iMaxHealth"))
    {
        maxHealth = GetEntProp(client, Prop_Data, "m_iMaxHealth");
    }
    if (maxHealth < 1)
    {
        maxHealth = 100;
    }
    g_BotBaseHealth[client] = maxHealth;
    int health = RoundToFloor(float(maxHealth) * g_TierHealth[tier]);
    if (health < 1)
    {
        health = 1;
    }
    if (HasEntProp(client, Prop_Data, "m_iMaxHealth"))
    {
        SetEntProp(client, Prop_Data, "m_iMaxHealth", health);
    }
    SetEntProp(client, Prop_Data, "m_iHealth", health);
    SetEntProp(client, Prop_Send, "m_iHealth", health);
    SetEntityRenderColor(client, g_TierColors[tier][0], g_TierColors[tier][1], g_TierColors[tier][2], 255);
    if (HasEntProp(client, Prop_Send, "m_bGlowEnabled"))
    {
        SetEntProp(client, Prop_Send, "m_bGlowEnabled", 1);
    }
    if (HasEntProp(client, Prop_Send, "m_glowColorOverride"))
    {
        int packed = (g_TierColors[tier][0] << 16) | (g_TierColors[tier][1] << 8) | g_TierColors[tier][2];
        SetEntProp(client, Prop_Send, "m_glowColorOverride", packed);
    }
    ApplyThreatCombatAttributes(client, tier);
}

void ApplyThreatCombatAttributes(int client, RenownTier tier)
{
#if defined _tf2attributes_included
    // Without the tf2attributes plugin the natives are unbound and every robot
    // spawn would throw, cutting the spawn handler short.
    if (!LibraryExists("tf2attributes"))
    {
        return;
    }
    float attackRate = 1.0 / g_TierScale[tier];
    if (attackRate < 0.5)
    {
        attackRate = 0.5;
    }
    for (int slot = 0; slot < 3; slot++)
    {
        int weapon = GetPlayerWeaponSlot(client, slot);
        if (weapon == -1 || !IsValidEntity(weapon))
        {
            continue;
        }
        TF2Attrib_SetByName(weapon, "fire rate bonus", attackRate);
        TF2Attrib_SetByName(weapon, "move speed bonus", g_TierScale[tier]);
    }
#endif
}

public Action Timer_RandomizeThreatSpawn(Handle timer, any userid)
{
    int bot = GetClientOfUserId(userid);
    if (!IsThreatClient(bot) || !g_RunActive)
    {
        return Plugin_Stop;
    }

    float origin[3];
    if (GetConVarBool(g_CvarRandomizeVariantSpawns) && FindRandomThreatSpawnOrigin(origin, bot))
    {
        TeleportEntity(bot, origin, NULL_VECTOR, NULL_VECTOR);
        QueueThreatGroundCheck(bot);
    }
    SpawnMvmTeleport(bot);
    return Plugin_Stop;
}

void QueueThreatGroundCheck(int bot, int attempt = 0)
{
    if (!IsThreatClient(bot))
    {
        return;
    }
    int data = (GetClientUserId(bot) << 3) | attempt;
    CreateTimer(0.15, Timer_VerifyThreatSpawn, data, TIMER_FLAG_NO_MAPCHANGE);
}

public Action Timer_VerifyThreatSpawn(Handle timer, any data)
{
    int attempt = data & 7;
    int bot = GetClientOfUserId(data >> 3);
    if (!IsThreatClient(bot) || (GetEntityFlags(bot) & FL_ONGROUND) != 0)
    {
        return Plugin_Stop;
    }
    if (attempt >= 3)
    {
        LogError("Renown could not settle threat bot %d on a ground-valid nav position after %d retries", bot, attempt);
        return Plugin_Stop;
    }

    float origin[3];
    if (FindRandomThreatSpawnOrigin(origin, bot))
    {
        TeleportEntity(bot, origin, NULL_VECTOR, NULL_VECTOR);
        QueueThreatGroundCheck(bot, attempt + 1);
    }
    return Plugin_Stop;
}

bool FindRandomThreatSpawnOrigin(float origin[3], int ignoreEntity = -1)
{
    float scale = 1.0;
    if (ignoreEntity >= 1 && ignoreEntity <= MaxClients && IsClientInGame(ignoreEntity) && HasEntProp(ignoreEntity, Prop_Send, "m_flModelScale"))
    {
        scale = GetEntPropFloat(ignoreEntity, Prop_Send, "m_flModelScale");
    }
    return FindRandomRenownNavSpawnOrigin(origin, ignoreEntity, scale);
}

void SpawnMvmTeleport(int client)
{
    if (!IsClientInGame(client))
    {
        return;
    }
    int particle = CreateEntityByName("info_particle_system");
    if (particle == -1)
    {
        return;
    }
    DispatchKeyValue(particle, "effect_name", RENOWN_SPAWN_PARTICLE);
    if (!DispatchSpawn(particle) || !IsValidEntity(particle))
    {
        if (IsValidEntity(particle))
        {
            AcceptEntityInput(particle, "Kill");
        }
        return;
    }
    float origin[3];
    GetClientAbsOrigin(client, origin);
    TeleportEntity(particle, origin, NULL_VECTOR, NULL_VECTOR);
    ActivateEntity(particle);
    AcceptEntityInput(particle, "start");
    PlayRenownVariantSpawnSound(client);
    // This is a spawn cue only; it never stays attached to the robot.
    CreateTimer(1.15, Timer_RemoveEntity, EntIndexToEntRef(particle), TIMER_FLAG_NO_MAPCHANGE);
}

public Action Timer_RemoveEntity(Handle timer, any ref)
{
    int entity = EntRefToEntIndex(ref);
    if (entity != INVALID_ENT_REFERENCE && IsValidEntity(entity))
    {
        AcceptEntityInput(entity, "Kill");
    }
    return Plugin_Stop;
}

RenownTier GetRandomTier()
{
    int pressure = g_Wave * 4;
    if (pressure > 200)
    {
        pressure = 200;
    }
    int roll = GetRandomInt(1, 1000);
    if (roll <= 470 - pressure)
    {
        return Tier_Civilian;
    }
    if (roll <= 700 - pressure)
    {
        return Tier_Freelance;
    }
    if (roll <= 865 - (pressure / 2))
    {
        return Tier_Mercenary;
    }
    if (roll <= 950)
    {
        return Tier_Commando;
    }
    if (roll <= 988)
    {
        return Tier_Assassin;
    }
    return Tier_Elite;
}

RenownTier GetThreatTier(int client)
{
    if (client < 1 || client > MaxClients)
    {
        return Tier_Civilian;
    }
    return view_as<RenownTier>(g_BotTier[client]);
}

bool IsThreatClient(int client)
{
    return client >= 1 && client <= MaxClients && IsClientInGame(client) && IsFakeClient(client) && g_BotTier[client] >= view_as<int>(Tier_Civilian) && g_BotTier[client] < view_as<int>(Tier_Count);
}
