#if defined _RENOWN_TEAM_OBJECTIVES_INCLUDED
    #endinput
#endif
#define _RENOWN_TEAM_OBJECTIVES_INCLUDED

void StartTeamObjectives()
{
    g_ObjectiveBotKills = 0;
    g_ObjectiveNextTaunt = GetGameTime() + GetRandomFloat(9.0, 18.0);
    g_ObjectiveNextRespawn = GetGameTime();
    strcopy(g_ObjectiveKey, sizeof(g_ObjectiveKey), "protect-engineer");
    StopRenownEscort();
    StopRenownRaid();
    // With renown_escort the Courier (escort.inc) replaces the standing
    // Engineers and announces itself when it sets off; on a map without a
    // nav mesh the Engineers stand until a Courier sets off. A Raid or Escort
    // playlist brings its own objective (run_objective.inc).
    if (GetRenownRunObjective() == RenownObjective_None && (!IsRenownEscortWanted() || !IsRenownEscortNavReady()))
    {
        ShowRenownAnnouncement("TEAM OBJECTIVE\nProtect the Engineers\nKeep the Civilian escort alive");
    }
}

void StopTeamObjectives()
{
    KickObjectiveEngineers();
    StopRenownEscort();
    StopRenownRaid();
}

// Pays baseXp to every merc on RED (the playlist XP multiplier applies) and
// plays them the sound. Returns the XP each merc got.
int PayRenownRedTeamXp(int baseXp, const char[] sound)
{
    int xp = ApplyRenownPlaylistXpMultiplier(baseXp);
    for (int client = 1; client <= MaxClients; client++)
    {
        if (!IsRenownPlayer(client) || GetClientTeam(client) != view_as<int>(TFTeam_Red) || !g_StateLoaded[client])
        {
            continue;
        }
        if (xp > 0)
        {
            GrantRenownXp(client, xp);
            SavePlayerState(client);
        }
        RenownPlayClientSound(client, sound);
    }
    return xp;
}

void KickObjectiveEngineers()
{
    for (int index = 0; index < RENOWN_MAX_OBJECTIVE_BOTS; index++)
    {
        int bot = g_ObjectiveBots[index];
        if (bot > 0 && IsClientInGame(bot) && IsFakeClient(bot))
        {
            KickClient(bot, "Renown objective reset");
        }
        g_ObjectiveBots[index] = -1;
    }
    g_ObjectiveNextRespawn = 0.0;
}

public Action Timer_TeamObjectiveTick(Handle timer)
{
    if (g_Mode != Mode_Expedition || !g_RunActive)
    {
        return Plugin_Continue;
    }
    if (GetRenownRunObjective() != RenownObjective_None && !IsRenownObjectiveStandingIn())
    {
        // A Raid or Escort playlist has its own objective instead. While it
        // waits for a route on a map without a nav mesh, the Engineers stand.
        KickObjectiveEngineers();
        return Plugin_Continue;
    }
    if (IsRenownEscortEnabled())
    {
        // The Courier escort replaces the standing Engineers. The old
        // contract keeps counting the seconds it is alive.
        KickObjectiveEngineers();
        if (IsRenownEscortCourierAlive())
        {
            AdvanceTeamObjectiveContracts("protect-engineer", 1);
        }
        return Plugin_Continue;
    }

    int living = 0;
    for (int index = 0; index < RENOWN_MAX_OBJECTIVE_BOTS; index++)
    {
        int bot = g_ObjectiveBots[index];
        if (bot > 0 && IsClientInGame(bot) && IsPlayerAlive(bot))
        {
            living++;
            if (GetGameTime() >= g_ObjectiveNextTaunt)
            {
                FakeClientCommand(bot, "taunt");
                g_ObjectiveNextTaunt = GetGameTime() + GetRandomFloat(12.0, 28.0);
            }
        }
        else if (bot > 0 && IsClientInGame(bot))
        {
            KickClient(bot, "Renown objective rotation");
            g_ObjectiveBots[index] = -1;
        }
    }

    if (living < RENOWN_MAX_OBJECTIVE_BOTS && GetGameTime() >= g_ObjectiveNextRespawn)
    {
        SpawnObjectiveEngineer();
        g_ObjectiveNextRespawn = GetGameTime() + 6.0;
    }

    if (living > 0)
    {
        AdvanceTeamObjectiveContracts("protect-engineer", 1);
    }
    return Plugin_Continue;
}

void SpawnObjectiveEngineer()
{
    int slot = -1;
    for (int index = 0; index < RENOWN_MAX_OBJECTIVE_BOTS; index++)
    {
        int bot = g_ObjectiveBots[index];
        if (bot <= 0 || !IsClientInGame(bot))
        {
            slot = index;
            break;
        }
    }
    if (slot == -1)
    {
        return;
    }

    int bot = CreateFakeClient("Renown Engineer");
    if (bot <= 0 || bot > MaxClients)
    {
        return;
    }
    g_ObjectiveBots[slot] = bot;
    g_DefenderBot[bot] = true;
    ChangeClientTeam(bot, TFTeam_Red);
    TF2_SetPlayerClass(bot, TFClass_Engineer, false, true);
    TF2_RespawnPlayer(bot);
    SetRenownCivilianModel(bot);
    SetObjectiveEngineerHealth(bot);
    float origin[3];
    if (FindRandomDefenderSpawnOrigin(origin, bot))
    {
        TeleportEntity(bot, origin, NULL_VECTOR, NULL_VECTOR);
    }
    SetEntityRenderColor(bot, 219, 164, 65, 255);
    RenownChatAll("An Engineer is entering the lane. Keep them alive.");
    ShowRenownAnnouncement("TEAM OBJECTIVE\nProtect the Engineers\nA Civilian replacement is entering the lane");
}

void SetObjectiveEngineerHealth(int bot)
{
    int health = 400;
    if (HasEntProp(bot, Prop_Data, "m_iMaxHealth"))
    {
        SetEntProp(bot, Prop_Data, "m_iMaxHealth", health);
    }
    SetEntProp(bot, Prop_Data, "m_iHealth", health);
    SetEntProp(bot, Prop_Send, "m_iHealth", health);
}

bool FindRandomDefenderSpawnOrigin(float origin[3], int ignoreEntity = -1)
{
    return FindRenownSafeSpawnOrigin(origin, view_as<int>(TFTeam_Red), ignoreEntity, 1.0);
}

bool IsObjectiveBot(int client)
{
    for (int index = 0; index < RENOWN_MAX_OBJECTIVE_BOTS; index++)
    {
        if (g_ObjectiveBots[index] == client)
        {
            return true;
        }
    }
    return false;
}

void HandleObjectiveBotDeath(int client)
{
    for (int index = 0; index < RENOWN_MAX_OBJECTIVE_BOTS; index++)
    {
        if (g_ObjectiveBots[index] == client)
        {
            g_ObjectiveBots[index] = -1;
            if (IsClientInGame(client) && IsFakeClient(client))
            {
                KickClient(client, "Renown objective protector down");
            }
            g_ObjectiveNextRespawn = GetGameTime() + 4.0;
            RenownChatAll("{error}An Engineer is down.{reset} Another one is on the way.");
            ShowRenownAnnouncement("TEAM OBJECTIVE\nEngineer down\nAnother Civilian protector will arrive soon");
            return;
        }
    }
}

void HandleObjectiveBotKill(int attacker, Event event)
{
    if (!IsObjectiveBot(attacker))
    {
        return;
    }
    char weapon[64];
    event.GetString("weapon", weapon, sizeof(weapon));
    if (StrContains(weapon, "wrench", false) == -1 && StrContains(weapon, "melee", false) == -1 && StrContains(weapon, "sentry", false) == -1)
    {
        return;
    }
    g_ObjectiveBotKills++;
    AdvanceTeamObjectiveContracts("protect-engineer-melee", 1);
}
