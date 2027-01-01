#if defined _RENOWN_ROBOTS_COUNTS_INCLUDED
    #endinput
#endif
#define _RENOWN_ROBOTS_COUNTS_INCLUDED

// Robots: counting robots seen and destroyed, tanks, and robot contracts.
// Included from robots.inc.

void AddRenownRobotCount(int client, int robot, bool destroyed)
{
    // No robot counts with sv_cheats on (cheats_guard.inc).
    if (IsRenownProgressPaused(client))
    {
        return;
    }
    if (destroyed)
    {
        RenownTrace("robot", "client=%d id=%s", client, g_RobotIds[robot]);
        if (g_RobotDestroyed[client][robot] < RENOWN_ROBOT_COUNT_CAP)
        {
            g_RobotDestroyed[client][robot]++;
        }
        g_RobotSessionDestroyed[client][robot] = true;
        return;
    }
    if (g_RobotSeen[client][robot] < RENOWN_ROBOT_COUNT_CAP)
    {
        g_RobotSeen[client][robot]++;
    }
    g_RobotSessionSeen[client][robot] = true;
}

// A merc who joined after a robot arrived meets it by damaging it. Once per
// kind and session: the sighting only has to reach the merc's log, with the
// next report. A robot not read yet (-1) counts for the whole team when it is.
void MeetRenownRobotByDamage(int client, int robot)
{
    if (robot < 0 || g_RobotSessionSeen[client][robot])
    {
        return;
    }
    AddRenownRobotCount(client, robot, false);
    if (g_RobotSessionSeen[client][robot])
    {
        LogMessage("Renown robot log: a merc met %s by damaging it", g_RobotIds[robot]);
    }
}

void CountRenownRobotSeen(int robot, int classIndex, bool giant, bool boss, const char[] icon)
{
    bool credited[MAXPLAYERS + 1];
    for (int client = 1; client <= MaxClients; client++)
    {
        if (IsRenownRobotMerc(client))
        {
            credited[client] = true;
            AddRenownRobotCount(client, robot, false);
        }
    }
    StartRenownContractCost();
    AdvanceRenownRobotContracts("renown_robot_seen", robot, classIndex, giant, boss, icon, credited);
    StopRenownContractCost();
}

void OnRenownRobotDeath(Event event)
{
    int victim = GetClientOfUserId(event.GetInt("userid"));
    if (victim < 1 || victim > MaxClients)
    {
        return;
    }
    if (!IsRenownRobotLogActive() || !IsRenownRobotClient(victim) || (event.GetInt("death_flags") & RENOWN_ROBOT_DEATHFLAG_FEIGN) != 0)
    {
        return;
    }
    // A robot that died before the timer read it is read now.
    int robot = IdentifyRenownRobot(victim);
    int attacker = GetClientOfUserId(event.GetInt("attacker"));
    bool byDefenders = attacker >= 1 && attacker <= MaxClients && attacker != victim && IsClientInGame(attacker) && GetClientTeam(attacker) == RenownMercTeam();
    if (robot != -1 && byDefenders)
    {
        bool credited[MAXPLAYERS + 1];
        int assister = GetClientOfUserId(event.GetInt("assister"));
        for (int client = 1; client <= MaxClients; client++)
        {
            if ((client == attacker || client == assister || g_RobotHitBy[victim][client]) && IsRenownRobotMerc(client))
            {
                credited[client] = true;
                AddRenownRobotCount(client, robot, true);
                if (StrEqual(g_RobotIds[robot], "sentry-buster"))
                {
                    AddStat(client, Stat_SentryBustersDestroyed, 1);
                }
            }
        }
        RenownTier charge = GetRenownRobotCharge(victim);
        // No contract counts out of a wave (wave_counting.inc), such as in the
        // seconds after a won mission, when the robots left still fall.
        if (!g_RenownEventUncounted)
        {
            StartRenownContractCost();
            AdvanceRenownRobotContracts("renown_robot_destroyed", robot, g_RobotClientClass[victim], g_RobotClientGiant[victim], g_RobotClientBoss[victim], g_RobotClientIcon[victim], credited, "", charge);
            StopRenownContractCost();
            LogRenownChargedRobotCounted(charge, credited);
        }
    }
    // Sometimes it drops its head (heads.inc), while it is still known.
    OnRenownHeadRobotDeath(victim, robot, byDefenders);
    g_RobotOfClient[victim] = -1;
    for (int merc = 0; merc <= MAXPLAYERS; merc++)
    {
        g_RobotHitBy[victim][merc] = false;
    }
}

// The Tank is not a player, so it has no name to read.
void HandleRenownRobotEntityCreated(int entity, const char[] classname)
{
    // Tank damage per weapon, with its own switch.
    HandleRenownWeaponEntityCreated(entity, classname);
    if (!StrEqual(classname, "tank_boss") || !IsRenownRobotLogActive())
    {
        return;
    }
    SDKHook(entity, SDKHook_OnTakeDamage, OnRenownTankDamaged);
    CreateTimer(RENOWN_ROBOT_IDENTIFY_DELAY, Timer_RenownTankArrived, EntIndexToEntRef(entity), TIMER_FLAG_NO_MAPCHANGE);
}

public Action Timer_RenownTankArrived(Handle timer, any ref)
{
    int entity = EntRefToEntIndex(ref);
    if (entity == INVALID_ENT_REFERENCE || !IsValidEntity(entity) || !IsRenownRobotLogActive())
    {
        return Plugin_Stop;
    }
    int robot = FindOrAddRenownRobot("tank", "Tank", "tank", RENOWN_ROBOT_CLASS_TANK, false, true);
    if (robot != -1)
    {
        CountRenownRobotSeen(robot, RENOWN_ROBOT_CLASS_TANK, false, true, "tank");
    }
    return Plugin_Stop;
}

void ResetRenownTankHits()
{
    for (int place = 0; place < RENOWN_ROBOT_TANKS; place++)
    {
        g_RobotTankRefs[place] = 0;
    }
    for (int client = 0; client <= MAXPLAYERS; client++)
    {
        g_RobotTankHits[client] = 0;
    }
    g_RobotTankLast = -1;
}

// The place of a Tank: its own, else one that is free or whose Tank is gone.
// More Tanks than places share the last one.
int FindOrAddRenownTankPlace(int ref)
{
    int open = -1;
    for (int place = 0; place < RENOWN_ROBOT_TANKS; place++)
    {
        if (g_RobotTankRefs[place] == ref)
        {
            return place;
        }
        if (open == -1 && (g_RobotTankRefs[place] == 0 || EntRefToEntIndex(g_RobotTankRefs[place]) == INVALID_ENT_REFERENCE))
        {
            open = place;
        }
    }
    if (open == -1)
    {
        return RENOWN_ROBOT_TANKS - 1;
    }
    g_RobotTankRefs[open] = ref;
    ClearRenownTankPlaceHits(open);
    return open;
}

void ClearRenownTankPlaceHits(int place)
{
    for (int client = 0; client <= MAXPLAYERS; client++)
    {
        g_RobotTankHits[client] &= ~(1 << place);
    }
}

// The Tank that was damaged last is the one that went down: its last hit
// raises the event, which names no Tank. Fills who hit it and forgets those
// hits; hits on another Tank stay. With no Tank known, every hit counts.
void TakeRenownTankHits(bool[] hit)
{
    int place = g_RobotTankLast;
    for (int client = 0; client <= MAXPLAYERS; client++)
    {
        hit[client] = place == -1 ? g_RobotTankHits[client] != 0 : (g_RobotTankHits[client] & (1 << place)) != 0;
    }
    if (place == -1)
    {
        ResetRenownTankHits();
        return;
    }
    ClearRenownTankPlaceHits(place);
    g_RobotTankRefs[place] = 0;
    g_RobotTankLast = -1;
}

// Before the damage lands, not after: the hit that destroys the Tank raises
// the "destroyed" event before a hook that runs afterwards.
public Action OnRenownTankDamaged(int victim, int &attacker, int &inflictor, float &damage, int &damagetype)
{
    int place = FindOrAddRenownTankPlace(EntIndexToEntRef(victim));
    g_RobotTankLast = place;
    if (damage > 0.0 && attacker >= 1 && attacker <= MaxClients && IsRenownRobotMerc(attacker))
    {
        if (g_RobotTankHits[attacker] == 0)
        {
            MeetRenownRobotByDamage(attacker, FindOrAddRenownRobot("tank", "Tank", "tank", RENOWN_ROBOT_CLASS_TANK, false, true));
        }
        g_RobotTankHits[attacker] |= 1 << place;
    }
    return Plugin_Continue;
}

void OnRenownTankDestroyed()
{
    if (!IsRenownRobotLogActive())
    {
        return;
    }
    int robot = FindOrAddRenownRobot("tank", "Tank", "tank", RENOWN_ROBOT_CLASS_TANK, false, true);
    bool hit[MAXPLAYERS + 1];
    TakeRenownTankHits(hit);
    bool credited[MAXPLAYERS + 1];
    for (int client = 1; client <= MaxClients; client++)
    {
        if (hit[client] && IsRenownRobotMerc(client) && robot != -1)
        {
            credited[client] = true;
            AddRenownRobotCount(client, robot, true);
            // The game's event names no player; everyone who hit the Tank
            // gets the stat.
            AddStat(client, Stat_TanksDestroyed, 1);
        }
    }
    if (robot != -1 && !g_RenownEventUncounted)
    {
        StartRenownContractCost();
        AdvanceRenownRobotContracts("renown_robot_destroyed", robot, RENOWN_ROBOT_CLASS_TANK, false, true, "tank", credited);
        StopRenownContractCost();
    }
}

// Runs for every robot seen and destroyed, so it checks only the contracts on
// this event (contracts_index.inc) that a credited merc's class can earn.
// headSize is a picked-up head's size (heads.inc), "" for any other event.
// charge is a destroyed robot's tier (class_mastery_charge.inc), else Tier_Count.
void AdvanceRenownRobotContracts(const char[] eventName, int robot, int classIndex, bool giant, bool boss, const char[] icon, const bool[] credited, const char[] headSize = "", RenownTier charge = Tier_Count)
{
    int creditedClasses = GetRenownCreditedClassBits(credited);
    int first, last;
    if (creditedClasses == 0 || !GetContractEventRange(eventName, first, last))
    {
        return;
    }
    for (int index = first; index < last; index++)
    {
        int contract = g_EventContracts[index];
        if ((g_ContractClassMask[contract] & creditedClasses) == 0 || !MatchesRenownRobotContract(contract, robot, classIndex, giant, boss, icon, headSize, charge))
        {
            continue;
        }
        // The "attacker_class" filter is about the merc, not the robot:
        // "destroy one as a Medic". It counts for every credited merc of that
        // class, also one who assisted.
        for (int client = 1; client <= MaxClients; client++)
        {
            if (credited[client] && RenownContractFitsMerc(contract, client))
            {
                ApplyContractProgress(client, contract, 1);
            }
        }
    }
}

bool MatchesRenownRobotContract(int contract, int robot, int classIndex, bool giant, bool boss, const char[] icon, const char[] headSize = "", RenownTier charge = Tier_Count)
{
    if (!MatchesText(GetModeName(), g_ContractMode[contract]) || !MatchesText(g_CurrentMap, g_ContractMap[contract]) || !MatchesText(g_CurrentMission, g_ContractMission[contract]))
    {
        return false;
    }
    for (int filter = 0; filter < RENOWN_MAX_CONTRACT_FILTERS; filter++)
    {
        // A merc filter is checked for each credited merc, in
        // RenownContractFitsMerc.
        if (g_ContractFilterFields[contract][filter][0] == '\0' || IsRenownMercFilter(g_ContractFilterFields[contract][filter]))
        {
            continue;
        }
        if (StrEqual(g_ContractFilterFields[contract][filter], "charge", false))
        {
            if (!MatchesRenownChargeFilter(charge, g_ContractFilterValues[contract][filter]))
            {
                return false;
            }
            continue;
        }
        char actual[RENOWN_ROBOT_ID_LENGTH];
        if (StrEqual(g_ContractFilterFields[contract][filter], "robot", false))
        {
            strcopy(actual, sizeof(actual), g_RobotIds[robot]);
        }
        else if (StrEqual(g_ContractFilterFields[contract][filter], "robot_class", false))
        {
            strcopy(actual, sizeof(actual), g_RobotClassIds[classIndex]);
        }
        else if (StrEqual(g_ContractFilterFields[contract][filter], "robot_icon", false))
        {
            strcopy(actual, sizeof(actual), icon);
        }
        else if (StrEqual(g_ContractFilterFields[contract][filter], "giant", false))
        {
            strcopy(actual, sizeof(actual), giant ? "1" : "0");
        }
        else if (StrEqual(g_ContractFilterFields[contract][filter], "boss", false))
        {
            strcopy(actual, sizeof(actual), boss ? "1" : "0");
        }
        else if (StrEqual(g_ContractFilterFields[contract][filter], "wave", false) || StrEqual(g_ContractFilterFields[contract][filter], "wave_index", false))
        {
            IntToString(g_Wave, actual, sizeof(actual));
        }
        else if (StrEqual(g_ContractFilterFields[contract][filter], "side", false))
        {
            // The side the mercs play: "attack" when they are BLU (#268).
            strcopy(actual, sizeof(actual), IsRenownAotAttack() ? "attack" : "defend");
        }
        else if (StrEqual(g_ContractFilterFields[contract][filter], "head_size", false) && headSize[0] != '\0')
        {
            strcopy(actual, sizeof(actual), headSize);
        }
        else
        {
            // A filter this file does not know never matches, so a contract
            // with a typing error does not count every robot.
            return false;
        }
        // An empty value is not "any" here: an icon filter must not match a
        // robot without an icon.
        if (g_ContractFilterValues[contract][filter][0] == '\0' || !MatchesText(actual, g_ContractFilterValues[contract][filter]))
        {
            return false;
        }
    }
    return true;
}
