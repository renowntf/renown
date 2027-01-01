#if defined _RENOWN_BOSSES_END_INCLUDED
    #endinput
#endif
#define _RENOWN_BOSSES_END_INCLUDED

// Halloween bosses: how a boss fight ends.
// Included from bosses.inc.

// ---- How it ends ------------------------------------------------------------

// Lets go of the boss without touching the entity: TF2 plays its death or
// its exit.
void ReleaseRenownBoss()
{
    int boss = GetRenownBossEntity();
    if (boss != -1)
    {
        SDKUnhook(boss, SDKHook_OnTakeDamagePost, OnRenownBossDamaged);
        SDKUnhook(boss, SDKHook_OnTakeDamageAlivePost, OnRenownBossDamaged);
    }
    g_BossEntity = INVALID_ENT_REFERENCE;
    g_BossType = -1;
}

void DefeatRenownBoss()
{
    int type = g_BossType;
    if (type < 0)
    {
        return;
    }
    RenownTrace("boss_down", "type=%s", g_RenownBossIds[type]);
    ReleaseRenownBoss();
    int xp = GetConVarInt(g_CvarBossesXp);
    bool credited[MAXPLAYERS + 1];
    int count = 0;
    for (int client = 1; client <= MaxClients; client++)
    {
#if defined RENOWN_ROBOT_TEST
        if (IsRenownRobotMerc(client))
        {
            LogMessage("Renown boss test: defeat, merc %d damage %d creditable %d", client, g_BossDamage[client], IsRenownBossCreditable(client));
        }
#endif
        if (IsRenownBossCreditable(client) && (g_BossDamage[client] > 0 || IsRenownBossMedicAssist(client)))
        {
            credited[client] = true;
            count++;
        }
    }
    LogRenownBossDefeated(type, credited);
    for (int client = 1; client <= MaxClients; client++)
    {
        if (!credited[client])
        {
            continue;
        }
        GrantRenownXp(client, xp);
        AddStat(client, Stat_HalloweenBosses, 1);
        AdvanceRenownBossContracts(client, type);
        PrintCenterText(client, "%s defeated: +%d XP", g_RenownBossNames[type], xp);
        RenownPlayClientSound(client, RENOWN_BOSS_SOUND_DEFEATED);
        SavePlayerState(client);
        SyncPlayer(client);
    }
    if (count > 0)
    {
        RenownChatAll("{value}%s{reset} is down: {xp}+%d XP{reset} each", g_RenownBossNames[type], xp);
    }
    else
    {
        RenownChatAll("{value}%s{reset} is down", g_RenownBossNames[type]);
    }
    LogMessage("Renown: %s defeated, %d merc%s credited", g_RenownBossIds[type], count, count == 1 ? "" : "s");
    char announcement[160];
    FormatEx(announcement, sizeof(announcement), "%s DEFEATED\n%d merc%s earned +%d XP", g_RenownBossTitles[type], count, count == 1 ? "" : "s", xp);
    ShowRenownAnnouncement(announcement);
}

// A merc on RED whose progress is loaded. A test build (RENOWN_ROBOT_TEST)
// also counts the defenders' bots, as the robot log does.
bool IsRenownBossCreditable(int client)
{
#if defined RENOWN_ROBOT_TEST
    return IsRenownRobotMerc(client);
#else
    return IsRenownRobotMerc(client) && g_StateLoaded[client];
#endif
}

// A Medic healing someone who hit the boss helped take it down.
bool IsRenownBossMedicAssist(int client)
{
    if (TF2_GetPlayerClass(client) != TFClass_Medic || !IsPlayerAlive(client))
    {
        return false;
    }
    int medigun = GetPlayerWeaponSlot(client, 1);
    if (medigun == -1 || !HasEntProp(medigun, Prop_Send, "m_hHealingTarget"))
    {
        return false;
    }
    int target = GetEntPropEnt(medigun, Prop_Send, "m_hHealingTarget");
    return target >= 1 && target <= MaxClients && g_BossDamage[target] > 0;
}

// Time ran out. `vanish` removes a boss that does not leave by itself.
void EscapeRenownBoss(bool vanish)
{
    int type = g_BossType;
    int boss = GetRenownBossEntity();
    RenownTrace("boss_escape", "type=%s", type >= 0 ? g_RenownBossIds[type] : "none");
    if (type < 0 || boss == -1)
    {
        return;
    }
    ReleaseRenownBoss();
    if (vanish)
    {
        float origin[3];
        GetEntPropVector(boss, Prop_Send, "m_vecOrigin", origin);
        SpawnRenownBossVanish(origin);
        EmitGameSoundToAll("Halloween.spell_spawn_boss_disappear", boss);
        AcceptEntityInput(boss, "Kill");
    }
    RenownChatAll("{value}%s{reset} got away, no bonus", g_RenownBossNames[type]);
    LogMessage("Renown: %s got away", g_RenownBossIds[type]);
}

void SpawnRenownBossVanish(const float origin[3])
{
    int particle = CreateEntityByName("info_particle_system");
    if (particle == -1)
    {
        return;
    }
    DispatchKeyValue(particle, "effect_name", RENOWN_BOSS_VANISH_PARTICLE);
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
    CreateTimer(3.0, Timer_RemoveEntity, EntIndexToEntRef(particle), TIMER_FLAG_NO_MAPCHANGE);
}

// Removes the boss quietly: the wave failed, the run ended or the map changes.
void ClearRenownBoss()
{
    g_BossSerial++;
    g_BossPending = false;
    RemoveRenownBossSpawner();
    int boss = GetRenownBossEntity();
    ReleaseRenownBoss();
    if (boss != -1 && IsValidEntity(boss))
    {
        AcceptEntityInput(boss, "Kill");
    }
}

// From the quarter-second rules tick.
void TickRenownBosses()
{
    if (g_BossSpawner != INVALID_ENT_REFERENCE && GetGameTime() > g_BossSpawnerUntil)
    {
        // The king never rose: try again with the next wave.
        RemoveRenownBossSpawner();
        g_BossPending = true;
    }
    if (g_BossType < 0)
    {
        return;
    }
    if (GetRenownBossEntity() == -1)
    {
        // Gone without a word from TF2. The Skeleton King sends no death
        // event: gone at no health, or before its time with mercs on it,
        // it went down.
        if (g_BossLastHealth <= 0 || (g_BossType == RENOWN_BOSS_SKELETON_KING && GetGameTime() < g_BossEndsAt - 1.0 && AnyRenownBossDamage()))
        {
            DefeatRenownBoss();
            return;
        }
        // A boss TF2 removed with no escape event got away.
        int type = g_BossType;
        ReleaseRenownBoss();
        RenownChatAll("{value}%s{reset} got away, no bonus", g_RenownBossNames[type]);
        LogMessage("Renown: %s got away (removed by TF2)", g_RenownBossIds[type]);
        return;
    }
    float grace = (g_BossType == RENOWN_BOSS_MONOCULUS || g_BossType == RENOWN_BOSS_MERASMUS) ? RENOWN_BOSS_ESCAPE_GRACE : 0.0;
    if (GetGameTime() >= g_BossEndsAt + grace)
    {
        EscapeRenownBoss(true);
    }
}

void OnRenownBossesWaveFailed()
{
    ClearRenownBoss();
}

// A restart vote between two waves: TF2 takes the boss away with the round,
// and nobody beat it. One still to come comes with the next wave.
void OnRenownBossesMissionReset()
{
    bool pending = g_BossPending;
    ClearRenownBoss();
    g_BossPending = pending;
}

void OnRenownBossesRunEnded()
{
    ClearRenownBoss();
    g_BossWavesSince = 0;
}
