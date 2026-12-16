#if defined _RENOWN_MODES_EXPEDITION_INCLUDED
    #endinput
#endif
#define _RENOWN_MODES_EXPEDITION_INCLUDED

// Modes: Expedition rules, the robots' markers and random bonus event timers.
// Included from modes.inc.

public Action Timer_ExpeditionRules(Handle timer)
{
    TickRenownDefenderBotsReady();
    TickRenownSquadFill();
    TickRenownRobotScale();
    TickRenownRollingWave();
    TickRenownStuckRobots();
    TickRenownRobotsInWalls();
    TickRenownTimePlayed();
    TickRenownHardcoreLock();
    TickRenownWavePars();
    TickRenownExtraction();
    TickRenownBosses();
    if (g_Mode != Mode_Expedition)
    {
        return Plugin_Continue;
    }
    // The waves never run out, even after sv_cheats went off (exp_endless.inc).
    KeepRenownEndlessWaves();
    // Free-for-all: joins, sessions and the Gauntlet line (exp.inc).
    TickRenownExpedition();
    // Gauntlet: the squad and its perk picks (gauntlet.inc).
    TickRenownGauntlet();
    // Steady money while the run is live (exp_cash.inc).
    TickRenownExpeditionCash();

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
// bomb. An Expedition has the bomb off (and an AOT map's intel): there
// Renown's markers lead the robots, on MvM and AOT maps alike, and AOT keeps
// its own marker off (AOT_OnRobotMarker, aot_bridge.inc). In Attack on
// Teufort, on a map with no flag, aot.smx leads them with its marker.
bool IsRenownRobotMarkerWanted()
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
    if (!IsRenownRobotMarkerWanted())
    {
        RemoveRenownRobotMarkers();
        return Plugin_Continue;
    }

    // Expeditions and the Gauntlet: the robots roam the map (robot_roam.inc).
    if (RenownRobotsRoam(GetRenownRunObjective()))
    {
        RemovePressureFlag();
        TickRenownRoamMarkers();
        return Plugin_Continue;
    }
    RemoveRenownRoamMarkers();

    // Raid and Escort: the robots come for the one holder of the pressure
    // flag. Escort: that is the Civilian. When it goes down, the next pass
    // puts the marker on a merc at once.
    if (IsRenownPressureOnCivilian())
    {
        HoldPressureFlagOnCivilian();
        g_NextPressureAt = 0.0;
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
