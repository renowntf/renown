#if defined _RENOWN_BOSSES_BOOK_INCLUDED
    #endinput
#endif
#define _RENOWN_BOSSES_BOOK_INCLUDED

// Halloween bosses: the Collector's Book, contracts and the admin command.
// Included from bosses.inc.

// ---- The Collector's Book ---------------------------------------------------

// The boss's place in the robot list, or -1 when the log is off or full.
int FindRenownBossLogEntry(int type)
{
    if (type < 0 || type >= RENOWN_BOSS_COUNT || !IsRenownRobotLogActive())
    {
        return -1;
    }
    return FindOrAddRenownRobot(g_RenownBossBookIds[type], g_RenownBossBookNames[type], "", RENOWN_BOSS_LOG_CLASS, false, true);
}

// The boss crashed the wave: every merc on RED has met it.
void LogRenownBossMet(int type)
{
    int entry = FindRenownBossLogEntry(type);
    if (entry == -1)
    {
        return;
    }
    for (int client = 1; client <= MaxClients; client++)
    {
        if (IsRenownRobotMerc(client))
        {
            AddRenownRobotCount(client, entry, false);
        }
    }
}

// The boss went down: the credited mercs have defeated it. Their report goes
// out now, so "New in your Collector's Book" comes with the fight, not with
// the end of the wave.
void LogRenownBossDefeated(int type, const bool[] credited)
{
    int entry = FindRenownBossLogEntry(type);
    if (entry == -1)
    {
        return;
    }
    for (int client = 1; client <= MaxClients; client++)
    {
        if (!credited[client] || !IsRenownRobotMerc(client))
        {
            continue;
        }
        AddRenownRobotCount(client, entry, true);
        if (!IsFakeClient(client))
        {
            SendRenownRobotReport(client, false);
        }
    }
}

// ---- Contracts --------------------------------------------------------------

// Contracts can ask for Halloween bosses: event "renown_boss_defeated", with
// the filters "halloween_boss" (horsemann, monoculus, merasmus,
// skeleton_king), "wave", and the merc's class.
void AdvanceRenownBossContracts(int client, int type)
{
    for (int contract = 0; contract < g_ContractCount; contract++)
    {
        if (!StrEqual(g_ContractEvent[contract], "renown_boss_defeated", false) || !MatchesText(GetModeName(), g_ContractMode[contract]) || !MatchesText(g_CurrentMap, g_ContractMap[contract]))
        {
            continue;
        }
        if (!MatchesRenownBossFilters(contract, type) || !RenownContractFitsMerc(contract, client))
        {
            continue;
        }
        ApplyContractProgress(client, contract, 1);
    }
}

bool MatchesRenownBossFilters(int contract, int type)
{
    for (int filter = 0; filter < RENOWN_MAX_CONTRACT_FILTERS; filter++)
    {
        if (g_ContractFilterFields[contract][filter][0] == '\0' || IsRenownMercFilter(g_ContractFilterFields[contract][filter]))
        {
            continue;
        }
        char actual[32];
        if (StrEqual(g_ContractFilterFields[contract][filter], "halloween_boss", false))
        {
            strcopy(actual, sizeof(actual), g_RenownBossIds[type]);
        }
        else if (StrEqual(g_ContractFilterFields[contract][filter], "wave", false) || StrEqual(g_ContractFilterFields[contract][filter], "wave_index", false))
        {
            IntToString(g_Wave, actual, sizeof(actual));
        }
        else
        {
            // An unknown filter never matches.
            return false;
        }
        if (g_ContractFilterValues[contract][filter][0] == '\0' || !MatchesText(actual, g_ContractFilterValues[contract][filter]))
        {
            return false;
        }
    }
    return true;
}

// ---- Admin -------------------------------------------------------------------

public Action CommandRenownBoss(int client, int args)
{
    int type = PickRenownBossType();
    if (args >= 1)
    {
        char id[32];
        GetCmdArg(1, id, sizeof(id));
        type = FindRenownBossType(id);
        if (type == -1)
        {
            RenownReply(client, "{error}Unknown boss{reset}, list sent to your console");
            RenownConsole(client, "Bosses: horsemann, monoculus, merasmus, skeleton_king");
            return Plugin_Handled;
        }
    }
    if (GetRenownBossEntity() != -1 || g_BossSpawner != INVALID_ENT_REFERENCE)
    {
        RenownReply(client, "{error}A boss is already on the map{reset}");
        return Plugin_Handled;
    }
    if (!SummonRenownBoss(type))
    {
        RenownReply(client, "{error}No spot for %s on this map{reset}", g_RenownBossNames[type]);
        return Plugin_Handled;
    }
    MarkRenownRunInvalid("spawned", "sm_renown_boss");
    LogAction(client, -1, "\"%L\" summoned the boss %s", client, g_RenownBossNames[type]);
    RenownReply(client, "{value}%s{reset} is on its way", g_RenownBossNames[type]);
    return Plugin_Handled;
}
