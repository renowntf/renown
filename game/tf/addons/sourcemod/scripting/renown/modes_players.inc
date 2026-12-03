#if defined _RENOWN_MODES_PLAYERS_INCLUDED
    #endinput
#endif
#define _RENOWN_MODES_PLAYERS_INCLUDED

// Modes: ammo, MvM player limits, auto ready and stuck robots.
// Included from modes.inc.

void RefillPlayerAmmo(int client)
{
    if (!HasEntProp(client, Prop_Send, "m_iAmmo"))
    {
        return;
    }
    int ammoCount = GetEntPropArraySize(client, Prop_Send, "m_iAmmo");
    if (ammoCount < 1)
    {
        return;
    }
    if (ammoCount > 64)
    {
        ammoCount = 64;
    }
    for (int ammo = 0; ammo < ammoCount; ammo++)
    {
        SetEntProp(client, Prop_Send, "m_iAmmo", 999, 4, ammo);
    }
}

void ApplyExpeditionAmmoRegen(int client)
{
#if defined _tf2attributes_included
    if (!LibraryExists("tf2attributes") || !IsRenownPlayer(client) || !IsPlayerAlive(client))
    {
        return;
    }

    // Attribute 112 is an on-wearer percentage that replenishes reserved ammo
    // every five seconds. 100% plus the server refill loop makes the Expedition
    // rule reliable even for weapons whose client ammo HUD lags behind.
    Address current = TF2Attrib_GetByDefIndex(client, RENOWN_EXPEDITION_AMMO_REGEN_ATTRIBUTE);
    if (current == Address_Null || FloatAbs(TF2Attrib_GetValue(current) - RENOWN_EXPEDITION_AMMO_REGEN_VALUE) > 0.01)
    {
        if (TF2Attrib_SetByDefIndex(client, RENOWN_EXPEDITION_AMMO_REGEN_ATTRIBUTE, RENOWN_EXPEDITION_AMMO_REGEN_VALUE))
        {
            TF2Attrib_ClearCache(client);
        }
    }
#endif
}

void ApplyMvMPlayerLimits()
{
    if (g_CvarMvmMinPlayers != null)
    {
        SetConVarInt(g_CvarMvmMinPlayers, 1, true, true);
    }
    // A free-for-all Expedition sets its own team size and robots (exp.inc).
    if (ApplyRenownExpeditionMode() || !IsRenownMvmRuntime())
    {
        return;
    }

    int players = GetConVarInt(g_CvarMvmPlayerSlots);
    if (players < 1)
    {
        players = RENOWN_MVM_PLAYER_SLOTS;
    }
    if (players > 10)
    {
        players = 10;
    }

    int maxConnected = GetConVarInt(g_CvarMvmMaxConnected);
    if (maxConnected < players)
    {
        maxConnected = players;
    }
    if (maxConnected > 32)
    {
        maxConnected = 32;
    }
    if (g_CvarMvmDefenders != null)
    {
        SetConVarInt(g_CvarMvmDefenders, players);
    }
    if (g_CvarMvmMaxConnectedPlayers != null)
    {
        SetConVarInt(g_CvarMvmMaxConnectedPlayers, maxConnected);
    }
    if (MaxClients < players)
    {
        LogError("Renown requested %d MvM players but MaxClients=%d; launch the server with +maxplayers 32 or higher", players, MaxClients);
    }
}

void QueueExpeditionAutoReady(int client)
{
    if (!GetConVarBool(g_CvarExpeditionAutoReady) || g_Mode != Mode_Expedition || !IsRenownMvmRuntime() || !IsRenownPlayer(client) || GetClientTeam(client) != view_as<int>(TFTeam_Red))
    {
        return;
    }
    CreateTimer(1.0, Timer_AutoReadyExpeditionPlayer, GetClientUserId(client), TIMER_FLAG_NO_MAPCHANGE);
}

void QueueExpeditionAutoReadyAll()
{
    if (!GetConVarBool(g_CvarExpeditionAutoReady) || g_Mode != Mode_Expedition || !IsRenownMvmRuntime())
    {
        return;
    }
    for (int client = 1; client <= MaxClients; client++)
    {
        QueueExpeditionAutoReady(client);
    }
}

public Action Timer_AutoReadyExpeditionPlayer(Handle timer, any userid)
{
    int client = GetClientOfUserId(userid);
    if (!GetConVarBool(g_CvarExpeditionAutoReady) || g_Mode != Mode_Expedition || !IsRenownMvmRuntime() || !IsRenownPlayer(client))
    {
        return Plugin_Stop;
    }

    int required = 1;
    if (g_CvarMvmMinPlayers != null)
    {
        required = GetConVarInt(g_CvarMvmMinPlayers);
        if (required < 1)
        {
            required = 1;
        }
    }
    int readyPlayers = 0;
    for (int player = 1; player <= MaxClients; player++)
    {
        if (IsRenownPlayer(player) && GetClientTeam(player) == view_as<int>(TFTeam_Red))
        {
            readyPlayers++;
        }
    }
    if (readyPlayers < required)
    {
        return Plugin_Stop;
    }

    FakeClientCommand(client, "tournament_player_readystate 1");
    return Plugin_Stop;
}

// Renown's own RED bots (the standing Engineers, the Courier) are players to
// TF2. While one of them is not ready, a merc who readies up only gets the
// 150-second countdown instead of the 10-second one, before every wave (found
// by the self-test). They ready up right after the mercs: only once every
// merc on RED is ready, so a bot never starts a wave by itself.
void TickRenownDefenderBotsReady()
{
    if (!IsRenownMvmRuntime() || GameRules_GetRoundState() != RoundState_BetweenRounds)
    {
        return;
    }
    int mercs;
    int ready;
    for (int client = 1; client <= MaxClients; client++)
    {
        if (IsRenownPlayer(client) && GetClientTeam(client) == view_as<int>(TFTeam_Red))
        {
            mercs++;
            if (GameRules_GetProp("m_bPlayerReady", 1, client))
            {
                ready++;
            }
        }
    }
    if (mercs == 0 || ready < mercs)
    {
        return;
    }
    for (int client = 1; client <= MaxClients; client++)
    {
        if (g_DefenderBot[client] && IsClientInGame(client) && IsFakeClient(client) && GetClientTeam(client) == view_as<int>(TFTeam_Red) && !GameRules_GetProp("m_bPlayerReady", 1, client))
        {
            FakeClientCommand(client, "tournament_player_readystate 1");
        }
    }
}

// A robot in its spawn room cannot be hurt, and a wave ends only when every
// robot is gone. On a normal map run as AOT a robot can fail to get out: the
// self-test found two Giant Heavies wedged in BLU's spawn room on Foundry,
// and the wave never ended. A robot that has stood there for a minute is
// removed in Expeditions; a Mission on an MvM map is left to TF2. On an AOT
// map aot.smx keeps the same watch itself (aot/stuck.inc).
void TickRenownStuckRobots()
{
    float now = GetGameTime();
    if (now < g_NextStuckRobotCheckAt)
    {
        return;
    }
    g_NextStuckRobotCheckAt = now + 2.0;
    bool watch = g_RunActive && IsRenownMvmRuntime() && g_Mode == Mode_Expedition && !g_RenownAotRuntime && GameRules_GetRoundState() == RoundState_RoundRunning;
    for (int client = 1; client <= MaxClients; client++)
    {
        if (!watch || !IsClientInGame(client) || !IsFakeClient(client) || GetClientTeam(client) != view_as<int>(TFTeam_Blue) || !IsPlayerAlive(client)
            || !TF2_IsPlayerInCondition(client, TFCond_UberchargedHidden))
        {
            g_RobotInSpawnSince[client] = 0.0;
            continue;
        }
        if (g_RobotInSpawnSince[client] <= 0.0)
        {
            g_RobotInSpawnSince[client] = now;
            continue;
        }
        if (now - g_RobotInSpawnSince[client] >= RENOWN_ROBOT_SPAWN_ROOM_LIMIT)
        {
            g_RobotInSpawnSince[client] = 0.0;
            LogMessage("Renown: %N stood in its spawn room for %.0f seconds on %s and was removed so the wave can end", client, RENOWN_ROBOT_SPAWN_ROOM_LIMIT, g_CurrentMap);
            RenownTrace("robot_stuck", "client=%d", client);
            ForcePlayerSuicide(client);
        }
    }
}
