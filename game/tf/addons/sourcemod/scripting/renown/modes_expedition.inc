#if defined _RENOWN_MODES_EXPEDITION_INCLUDED
    #endinput
#endif
#define _RENOWN_MODES_EXPEDITION_INCLUDED

// Modes: Expedition rules, pressure and random bonus event timers.
// Included from modes.inc.

public Action Timer_ExpeditionRules(Handle timer)
{
    TickRenownDefenderBotsReady();
    TickRenownRollingWave();
    TickRenownStuckRobots();
    TickRenownTimePlayed();
    TickRenownHardcoreLock();
    TickRenownWavePars();
    TickRenownExtraction();
    TickRenownBosses();
    if (g_Mode != Mode_Expedition)
    {
        return Plugin_Continue;
    }
    // The waves never run out, even after sv_cheats went off (exp_threat.inc).
    KeepRenownEndlessWaves();
    // Free-for-all: joins, sessions, threat and the Threat line (exp.inc).
    TickRenownExpedition();
    // Gauntlet: the squad and its perk picks (gauntlet.inc).
    TickRenownGauntlet();

    float now = GetGameTime();
    float delay = GetConVarFloat(g_CvarExpeditionRegenDelay);
    float rate = GetConVarFloat(g_CvarExpeditionRegenRate);
    // Read once per tick instead of once per player per tick.
    bool unlimitedAmmo = GetConVarBool(g_CvarExpeditionUnlimitedAmmo);
    // Bloodlust replaces passive regen with healing on every robot kill.
    bool regen = !RenownModifierActive(Modifier_Bloodlust);
    for (int client = 1; client <= MaxClients; client++)
    {
        if (!IsRenownPlayer(client) || !IsPlayerAlive(client))
        {
            continue;
        }
        if (unlimitedAmmo)
        {
            ApplyExpeditionAmmoRegen(client);
            RefillPlayerAmmo(client);
        }
        if (!regen || now - g_LastDamageTime[client] < delay)
        {
            continue;
        }

        int currentHealth = GetClientHealth(client);
        int maxHealth = currentHealth;
        if (HasEntProp(client, Prop_Data, "m_iMaxHealth"))
        {
            maxHealth = GetEntProp(client, Prop_Data, "m_iMaxHealth");
        }
        if (maxHealth <= 0 || currentHealth >= maxHealth)
        {
            continue;
        }

        int heal = RoundToCeil(rate * RENOWN_HEALTH_TICK);
        if (heal < 1)
        {
            heal = 1;
        }
        int nextHealth = currentHealth + heal;
        if (nextHealth > maxHealth)
        {
            nextHealth = maxHealth;
        }
        SetEntityHealth(client, nextHealth);
    }
    return Plugin_Continue;
}

// Robots need something to walk to. In a Mission on an MvM map that is the
// bomb. An Expedition has the bomb off: there the pressure marker leads the
// robots to the mercs. On a map with no flag run as AOT, aot.smx leads them
// with a marker of its own (AOT_OnRobotMarker, aot_bridge.inc).
bool IsRenownPressureWanted()
{
    if (!g_RunActive)
    {
        return false;
    }
    // Only while a wave runs: there are no robots to lead between waves, and
    // TF2 deletes every entity a plugin made when it restarts a round.
    if (IsRenownMvmRuntime() && GameRules_GetRoundState() != RoundState_RoundRunning)
    {
        return false;
    }
    return g_Mode == Mode_Expedition;
}

public Action Timer_ExpeditionPressure(Handle timer)
{
    if (!IsRenownPressureWanted())
    {
        RemovePressureFlag();
        return Plugin_Continue;
    }

    HoldPressureFlagDropped();
    float now = GetGameTime();
    if (now < g_NextPressureAt)
    {
        return Plugin_Continue;
    }

    float interval = GetConVarFloat(g_CvarExpeditionPressureInterval);
    if (interval < 5.0)
    {
        interval = 5.0;
    }
    g_NextPressureAt = now + interval;
    TeleportPressureFlagToRandomPlayer(-1);
    return Plugin_Continue;
}

public Action Timer_ApplyExpeditionObjective(Handle timer)
{
    if (g_Mode == Mode_Expedition)
    {
        DisableExpeditionBombObjective();
    }
    g_ObjectiveTimer = null;
    return Plugin_Stop;
}

public Action Timer_RandomBonusEvent(Handle timer)
{
    if (!g_RunActive)
    {
        return Plugin_Continue;
    }
    float now = GetGameTime();
    if (g_RandomEventMultiplier > 1 && now >= g_RandomEventEndsAt)
    {
        g_RandomEventMultiplier = 1;
        g_RandomEventName[0] = '\0';
        RenownChatAll("Credit Surge is over, XP back to normal");
        ShowRenownAnnouncement("BONUS EVENT ENDED\nCredit Surge is offline\nReturn to the normal XP rate");
        g_NextRandomEventAt = now + GetRandomFloat(240.0, 420.0);
    }
    if (g_RandomEventMultiplier == 1 && now >= g_NextRandomEventAt && GetRandomInt(0, 100) <= 35)
    {
        g_RandomEventMultiplier = 2;
        g_RandomEventEndsAt = now + GetRandomFloat(150.0, 300.0);
        strcopy(g_RandomEventName, sizeof(g_RandomEventName), "Credit Surge");
        RenownChatAll("{value}Credit Surge{reset}: credits worth {value}2x XP{reset} for now");
        ShowRenownAnnouncement("RANDOM EVENT\nCREDIT SURGE · 2x XP\nPick up MvM credits now");
    }
    return Plugin_Continue;
}
