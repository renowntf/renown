#if defined _RENOWN_ROBOTS_INCLUDED
    #endinput
#endif
#define _RENOWN_ROBOTS_INCLUDED

// The robot log: which robots each merc has met and helped destroy.
//
// A robot is told apart by the name its population file gives it. TF2 puts
// that name on the robot as its player name, so this file reads it off the
// robot itself, together with its class, its wave-bar icon, and whether it is
// a giant or a boss. No population file is parsed here.
//
//   - The id of a robot is its name in lower case, with every run of other
//     characters turned into one dash: "Giant Rapid Fire Soldier" is
//     "giant-rapid-fire-soldier". A robot without a name ("TFBot") is its
//     class: "scout". A Tank is "tank". The API and the site use the same
//     rule (robotIdFromName in packages/game-data/src/robot-log.ts).
//   - Seen: a robot arrived while the merc was on the defending team.
//   - Destroyed: the robot was killed by the defenders and the merc got the
//     kill or the assist, or damaged it before it died.
//
// Contracts can name a robot. Events "renown_robot_destroyed" and
// "renown_robot_seen", with the filters "robot" (the id), "robot_class",
// "robot_icon", "giant" and "boss" ("1" or "0"), "wave", and "attacker_class"
// (the class the credited merc is playing).
//
// Counts go to the API as additions since the last report, at the end of
// each wave, with the regular sync, and when a merc leaves. A report that got
// no answer is sent again under the same batch name, so the API counts it
// once.

#define RENOWN_MAX_ROBOTS 192
// Keep in step with ROBOT_REPORT_MAX_ROBOTS in robot-log.ts.
#define RENOWN_ROBOT_BATCH 48
// Keep in step with ROBOT_ID_MAX_LENGTH, ROBOT_NAME_MAX_LENGTH and
// ROBOT_ICON_MAX_LENGTH in robot-log.ts (one more, for the end of the string).
#define RENOWN_ROBOT_ID_LENGTH 48
#define RENOWN_ROBOT_NAME_LENGTH 64
#define RENOWN_ROBOT_ICON_LENGTH 48
// Keep in step with ROBOT_REPORT_MAX_COUNT in robot-log.ts.
#define RENOWN_ROBOT_COUNT_CAP 5000
// TF2 names the robot, sets its class and marks a giant after the spawn
// event, so the robot is read a moment later.
#define RENOWN_ROBOT_IDENTIFY_DELAY 0.2
#define RENOWN_ROBOT_CLASS_TANK 10
#define RENOWN_ROBOT_RETRY_SECONDS 300
#define RENOWN_ROBOT_NEWS_MAX 4
#define RENOWN_ROBOT_DEATHFLAG_FEIGN 32

ConVar g_CvarRobotLog;

// Every kind of robot met since the plugin started. A report names robots by
// their place in this list, so the list is only emptied when nothing waits
// to be reported.
int g_RobotCount;
char g_RobotIds[RENOWN_MAX_ROBOTS][RENOWN_ROBOT_ID_LENGTH];
char g_RobotNames[RENOWN_MAX_ROBOTS][RENOWN_ROBOT_NAME_LENGTH];
char g_RobotIcons[RENOWN_MAX_ROBOTS][RENOWN_ROBOT_ICON_LENGTH];
int g_RobotClass[RENOWN_MAX_ROBOTS];
bool g_RobotGiant[RENOWN_MAX_ROBOTS];
bool g_RobotBoss[RENOWN_MAX_ROBOTS];
bool g_RobotListFullLogged;

// Indexed by TFClassType, and RENOWN_ROBOT_CLASS_TANK for the Tank.
char g_RobotClassIds[11][] = { "", "scout", "sniper", "soldier", "demoman", "medic", "heavy", "pyro", "spy", "engineer", "tank" };
char g_RobotClassLabels[11][] = { "", "Scout", "Sniper", "Soldier", "Demoman", "Medic", "Heavy", "Pyro", "Spy", "Engineer", "Tank" };

// The robot in a client slot: its place in the list, or -1. The class, icon
// and flags are the robot's own, because two robots can share a name.
int g_RobotOfClient[MAXPLAYERS + 1];
int g_RobotClientClass[MAXPLAYERS + 1];
bool g_RobotClientGiant[MAXPLAYERS + 1];
bool g_RobotClientBoss[MAXPLAYERS + 1];
char g_RobotClientIcon[MAXPLAYERS + 1][RENOWN_ROBOT_ICON_LENGTH];
// [robot][merc]: the merc damaged this robot since it spawned.
bool g_RobotHitBy[MAXPLAYERS + 1][MAXPLAYERS + 1];
bool g_RobotTankHitBy[MAXPLAYERS + 1];

// Per merc and robot: what is not reported yet, and what is in the report
// that waits for the API's answer.
int g_RobotSeen[MAXPLAYERS + 1][RENOWN_MAX_ROBOTS];
int g_RobotDestroyed[MAXPLAYERS + 1][RENOWN_MAX_ROBOTS];
int g_RobotSentSeen[MAXPLAYERS + 1][RENOWN_MAX_ROBOTS];
int g_RobotSentDestroyed[MAXPLAYERS + 1][RENOWN_MAX_ROBOTS];
// The number of the report that waits for an answer, 0 for none.
int g_RobotBatchSerial[MAXPLAYERS + 1];
int g_RobotBatchCounter[MAXPLAYERS + 1];
char g_RobotBatchMission[MAXPLAYERS + 1][RENOWN_MAX_RUN_MISSION];
// What the merc met since joining, for !robots.
bool g_RobotSessionSeen[MAXPLAYERS + 1][RENOWN_MAX_ROBOTS];
bool g_RobotSessionDestroyed[MAXPLAYERS + 1][RENOWN_MAX_ROBOTS];

int g_RobotBootStamp;
int g_RobotMutedUntil;
int g_RobotErrorLoggedAt;

void InitRenownRobots()
{
    g_CvarRobotLog = CreateConVar("renown_robot_log", "1", "Record which robots each merc meets and destroys, for the Collector's Book and robot contracts", FCVAR_NOTIFY, true, 0.0, true, 1.0);
    RegConsoleCmd("sm_robots", CommandRenownRobots, "Show the robots you met and destroyed since you joined");
    RegAdminCmd("sm_renown_robots", CommandRenownRobotList, ADMFLAG_GENERIC, "List every robot the server has identified, and what waits to be reported");
    g_RobotBootStamp = GetTime();
    for (int client = 0; client <= MAXPLAYERS; client++)
    {
        g_RobotOfClient[client] = -1;
    }
}

bool IsRenownRobotLogActive()
{
    return g_CvarRobotLog != null && GetConVarBool(g_CvarRobotLog) && IsRenownMvmRuntime();
}

bool IsRenownRobotClient(int client)
{
    return client >= 1 && client <= MaxClients && IsClientInGame(client) && IsFakeClient(client) && GetClientTeam(client) == view_as<int>(TFTeam_Blue);
}

// A merc the log counts for. A test build (spcomp RENOWN_ROBOT_TEST=1) also
// counts for the defenders' bots, so the log can be tried without players.
bool IsRenownRobotMerc(int client)
{
#if defined RENOWN_ROBOT_TEST
    return client >= 1 && client <= MaxClients && IsClientInGame(client) && GetClientTeam(client) == view_as<int>(TFTeam_Red);
#else
    return IsRenownPlayer(client) && GetClientTeam(client) == view_as<int>(TFTeam_Red);
#endif
}

// The list is emptied between maps once it is nearly full, and only when no
// merc has a count that still names a place in it.
void RenownRobotsMapStart()
{
    g_RobotListFullLogged = false;
    for (int client = 0; client <= MAXPLAYERS; client++)
    {
        g_RobotTankHitBy[client] = false;
    }
    if (g_RobotCount < RENOWN_MAX_ROBOTS - RENOWN_ROBOT_BATCH)
    {
        return;
    }
    for (int client = 1; client <= MaxClients; client++)
    {
        if (!IsClientInGame(client) || IsFakeClient(client))
        {
            continue;
        }
        if (g_RobotBatchSerial[client] != 0)
        {
            return;
        }
        for (int robot = 0; robot < g_RobotCount; robot++)
        {
            if (g_RobotSeen[client][robot] != 0 || g_RobotDestroyed[client][robot] != 0)
            {
                return;
            }
        }
    }
    g_RobotCount = 0;
    for (int client = 0; client <= MAXPLAYERS; client++)
    {
        g_RobotOfClient[client] = -1;
        for (int robot = 0; robot < RENOWN_MAX_ROBOTS; robot++)
        {
            g_RobotSessionSeen[client][robot] = false;
            g_RobotSessionDestroyed[client][robot] = false;
        }
    }
}

void RenownRobotsMapEnd()
{
    SendAllRenownRobotReports();
}

void ResetRenownRobotClient(int client)
{
    if (client < 1 || client > MAXPLAYERS)
    {
        return;
    }
    g_RobotOfClient[client] = -1;
    g_RobotClientIcon[client][0] = '\0';
    g_RobotTankHitBy[client] = false;
    g_RobotBatchSerial[client] = 0;
    g_RobotBatchCounter[client] = 0;
    g_RobotBatchMission[client][0] = '\0';
    for (int other = 0; other <= MAXPLAYERS; other++)
    {
        g_RobotHitBy[client][other] = false;
        g_RobotHitBy[other][client] = false;
    }
    for (int robot = 0; robot < RENOWN_MAX_ROBOTS; robot++)
    {
        g_RobotSeen[client][robot] = 0;
        g_RobotDestroyed[client][robot] = 0;
        g_RobotSentSeen[client][robot] = 0;
        g_RobotSentDestroyed[client][robot] = 0;
        g_RobotSessionSeen[client][robot] = false;
        g_RobotSessionDestroyed[client][robot] = false;
    }
}

// A merc who leaves takes their unreported counts along, so they go out now.
void OnRenownRobotClientDisconnect(int client)
{
    if (client >= 1 && client <= MaxClients && IsClientInGame(client) && !IsFakeClient(client))
    {
        SendRenownRobotReport(client, true);
    }
    ResetRenownRobotClient(client);
}

// Called for every game event the plugin hooks, before the stats are counted.
void HandleRenownRobotEvent(Event event, const char[] name)
{
    if (StrEqual(name, "player_spawn", false))
    {
        int client = GetClientOfUserId(event.GetInt("userid"));
        if (client < 1 || client > MaxClients)
        {
            return;
        }
        // The slot is a new robot now, whoever used it before.
        g_RobotOfClient[client] = -1;
        for (int merc = 0; merc <= MAXPLAYERS; merc++)
        {
            g_RobotHitBy[client][merc] = false;
        }
        if (IsRenownRobotLogActive() && IsRenownRobotClient(client))
        {
            CreateTimer(RENOWN_ROBOT_IDENTIFY_DELAY, Timer_IdentifyRenownRobot, GetClientUserId(client), TIMER_FLAG_NO_MAPCHANGE);
        }
        return;
    }
    if (StrEqual(name, "player_hurt", false))
    {
        int victim = GetClientOfUserId(event.GetInt("userid"));
        int attacker = GetClientOfUserId(event.GetInt("attacker"));
        if (victim >= 1 && victim <= MaxClients && attacker >= 1 && attacker <= MaxClients && attacker != victim && IsRenownRobotClient(victim) && IsRenownRobotMerc(attacker))
        {
            g_RobotHitBy[victim][attacker] = true;
        }
        return;
    }
    if (StrEqual(name, "player_death", false))
    {
        OnRenownRobotDeath(event);
        return;
    }
    if (StrEqual(name, "mvm_tank_destroyed_by_players", false))
    {
        OnRenownTankDestroyed();
        return;
    }
    if (StrEqual(name, "mvm_begin_wave", false))
    {
        for (int client = 0; client <= MAXPLAYERS; client++)
        {
            g_RobotTankHitBy[client] = false;
        }
        return;
    }
    if (StrEqual(name, "mvm_wave_complete", false) || StrEqual(name, "mvm_wave_failed", false) || StrEqual(name, "mvm_mission_complete", false))
    {
        SendAllRenownRobotReports();
    }
}

public Action Timer_IdentifyRenownRobot(Handle timer, any userId)
{
    int client = GetClientOfUserId(userId);
    if (IsRenownRobotLogActive() && IsRenownRobotClient(client) && IsPlayerAlive(client))
    {
        IdentifyRenownRobot(client);
    }
    return Plugin_Stop;
}

// Reads who the robot in this slot is and counts it as seen. Returns its
// place in the list, or -1 when it cannot be told.
int IdentifyRenownRobot(int client)
{
    if (g_RobotOfClient[client] != -1)
    {
        return g_RobotOfClient[client];
    }
    int classIndex = view_as<int>(TF2_GetPlayerClass(client));
    if (classIndex < 1 || classIndex > 9)
    {
        return -1;
    }
    // The escort bots of an Expedition are on the defenders' side, and an
    // objective bot is not from the population file.
    if (IsObjectiveBot(client))
    {
        return -1;
    }

    char name[RENOWN_ROBOT_NAME_LENGTH];
    GetClientName(client, name, sizeof(name));
    StripRenownNameNumber(name);
    CleanRenownRobotName(name);
    char id[RENOWN_ROBOT_ID_LENGTH];
    BuildRenownRobotId(name, id, sizeof(id));
    if (id[0] == '\0' || StrEqual(id, "tfbot"))
    {
        strcopy(id, sizeof(id), g_RobotClassIds[classIndex]);
        strcopy(name, sizeof(name), g_RobotClassLabels[classIndex]);
    }

    bool giant = HasEntProp(client, Prop_Send, "m_bIsMiniBoss") && GetEntProp(client, Prop_Send, "m_bIsMiniBoss") != 0;
    bool boss = HasEntProp(client, Prop_Send, "m_bUseBossHealthBar") && GetEntProp(client, Prop_Send, "m_bUseBossHealthBar") != 0;
    char icon[RENOWN_ROBOT_ICON_LENGTH];
    icon[0] = '\0';
    if (HasEntProp(client, Prop_Send, "m_iszClassIcon"))
    {
        GetEntPropString(client, Prop_Send, "m_iszClassIcon", icon, sizeof(icon));
        CleanRenownRobotIcon(icon);
    }

    int robot = FindOrAddRenownRobot(id, name, icon, classIndex, giant, boss);
    if (robot == -1)
    {
        return -1;
    }
    g_RobotOfClient[client] = robot;
    g_RobotClientClass[client] = classIndex;
    g_RobotClientGiant[client] = giant;
    g_RobotClientBoss[client] = boss;
    strcopy(g_RobotClientIcon[client], sizeof(g_RobotClientIcon[]), icon);
    CountRenownRobotSeen(robot, classIndex, giant, boss, icon);
    return robot;
}

int FindOrAddRenownRobot(const char[] id, const char[] name, const char[] icon, int classIndex, bool giant, bool boss)
{
    for (int robot = 0; robot < g_RobotCount; robot++)
    {
        if (StrEqual(g_RobotIds[robot], id))
        {
            return robot;
        }
    }
    if (g_RobotCount >= RENOWN_MAX_ROBOTS)
    {
        if (!g_RobotListFullLogged)
        {
            g_RobotListFullLogged = true;
            LogError("Renown robot list is full (%d kinds); new kinds are not logged until the next map", RENOWN_MAX_ROBOTS);
        }
        return -1;
    }
    int robot = g_RobotCount++;
    strcopy(g_RobotIds[robot], sizeof(g_RobotIds[]), id);
    strcopy(g_RobotNames[robot], sizeof(g_RobotNames[]), name);
    strcopy(g_RobotIcons[robot], sizeof(g_RobotIcons[]), icon);
    g_RobotClass[robot] = classIndex;
    g_RobotGiant[robot] = giant;
    g_RobotBoss[robot] = boss;
    for (int client = 0; client <= MAXPLAYERS; client++)
    {
        g_RobotSeen[client][robot] = 0;
        g_RobotDestroyed[client][robot] = 0;
        g_RobotSentSeen[client][robot] = 0;
        g_RobotSentDestroyed[client][robot] = 0;
        g_RobotSessionSeen[client][robot] = false;
        g_RobotSessionDestroyed[client][robot] = false;
    }
    return robot;
}

// When a player already has a robot's name, TF2 puts a number in front of the
// robot's: "(1)Soldier". The number is not part of who the robot is.
void StripRenownNameNumber(char[] name)
{
    if (name[0] != '(')
    {
        return;
    }
    int index = 1;
    while (name[index] >= '0' && name[index] <= '9')
    {
        index++;
    }
    if (index == 1 || name[index] != ')' || name[index + 1] == '\0')
    {
        return;
    }
    int start = index + 1;
    int length = 0;
    while (name[start + length] != '\0')
    {
        name[length] = name[start + length];
        length++;
    }
    name[length] = '\0';
}

// The same rule as robotIdFromName in robot-log.ts, byte by byte: a to z and
// 0 to 9 stay, A to Z become lower case, every run of other bytes is one
// dash, and no dash at either end.
void BuildRenownRobotId(const char[] name, char[] id, int maxlen)
{
    int length = 0;
    bool gap = false;
    for (int index = 0; name[index] != '\0' && length < maxlen - 1; index++)
    {
        int current = name[index] & 0xFF;
        if (current >= 'A' && current <= 'Z')
        {
            current += 32;
        }
        if ((current < 'a' || current > 'z') && (current < '0' || current > '9'))
        {
            gap = true;
            continue;
        }
        if (gap && length > 0)
        {
            if (length + 2 > maxlen - 1)
            {
                break;
            }
            id[length++] = '-';
        }
        gap = false;
        id[length++] = current;
    }
    id[length] = '\0';
}

// The report is JSON, which takes only whole UTF-8 characters. TF2 cuts a
// long name in the middle of one, and a name can hold control characters.
// Each such byte becomes a question mark.
void CleanRenownRobotName(char[] name)
{
    int index = 0;
    while (name[index] != '\0')
    {
        int lead = name[index] & 0xFF;
        if (lead < 0x80)
        {
            if (lead < 0x20 || lead == 0x7F)
            {
                name[index] = '?';
            }
            index++;
            continue;
        }
        int more = 0;
        if (lead >= 0xC2 && lead <= 0xDF)
        {
            more = 1;
        }
        else if (lead >= 0xE0 && lead <= 0xEF)
        {
            more = 2;
        }
        else if (lead >= 0xF0 && lead <= 0xF4)
        {
            more = 3;
        }
        bool whole = more > 0;
        for (int offset = 1; whole && offset <= more; offset++)
        {
            int next = name[index + offset] & 0xFF;
            if (next < 0x80 || next > 0xBF)
            {
                whole = false;
            }
        }
        if (whole)
        {
            // The ranges UTF-8 leaves out: too long a form, the surrogates,
            // and anything past the last code point.
            int second = name[index + 1] & 0xFF;
            if ((lead == 0xE0 && second < 0xA0) || (lead == 0xED && second > 0x9F) || (lead == 0xF0 && second < 0x90) || (lead == 0xF4 && second > 0x8F))
            {
                whole = false;
            }
        }
        if (!whole)
        {
            name[index] = '?';
            index++;
            continue;
        }
        index += more + 1;
    }
    TrimString(name);
}

// An icon is a file name such as "heavy_deflector".
void CleanRenownRobotIcon(char[] icon)
{
    for (int index = 0; icon[index] != '\0'; index++)
    {
        int current = icon[index] & 0xFF;
        if (current >= 'A' && current <= 'Z')
        {
            icon[index] = current + 32;
        }
        else if ((current < 'a' || current > 'z') && (current < '0' || current > '9') && current != '_')
        {
            icon[index] = '_';
        }
    }
}

void AddRenownRobotCount(int client, int robot, bool destroyed)
{
    if (destroyed)
    {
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
    AdvanceRenownRobotContracts("renown_robot_seen", robot, classIndex, giant, boss, icon, credited);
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
    bool byDefenders = attacker >= 1 && attacker <= MaxClients && attacker != victim && IsClientInGame(attacker) && GetClientTeam(attacker) == view_as<int>(TFTeam_Red);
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
            }
        }
        AdvanceRenownRobotContracts("renown_robot_destroyed", robot, g_RobotClientClass[victim], g_RobotClientGiant[victim], g_RobotClientBoss[victim], g_RobotClientIcon[victim], credited);
    }
    g_RobotOfClient[victim] = -1;
    for (int merc = 0; merc <= MAXPLAYERS; merc++)
    {
        g_RobotHitBy[victim][merc] = false;
    }
}

// The Tank is not a player, so it has no name to read.
void HandleRenownRobotEntityCreated(int entity, const char[] classname)
{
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

// Before the damage lands, not after: the hit that destroys the Tank raises
// the "destroyed" event before a hook that runs afterwards.
public Action OnRenownTankDamaged(int victim, int &attacker, int &inflictor, float &damage, int &damagetype)
{
    if (damage > 0.0 && attacker >= 1 && attacker <= MaxClients && IsRenownRobotMerc(attacker))
    {
        g_RobotTankHitBy[attacker] = true;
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
    bool credited[MAXPLAYERS + 1];
    for (int client = 1; client <= MaxClients; client++)
    {
        if (g_RobotTankHitBy[client] && IsRenownRobotMerc(client) && robot != -1)
        {
            credited[client] = true;
            AddRenownRobotCount(client, robot, true);
        }
        g_RobotTankHitBy[client] = false;
    }
    if (robot != -1)
    {
        AdvanceRenownRobotContracts("renown_robot_destroyed", robot, RENOWN_ROBOT_CLASS_TANK, false, true, "tank", credited);
    }
}

void AdvanceRenownRobotContracts(const char[] eventName, int robot, int classIndex, bool giant, bool boss, const char[] icon, const bool[] credited)
{
    for (int contract = 0; contract < g_ContractCount; contract++)
    {
        if (!MatchesRenownRobotContract(contract, eventName, robot, classIndex, giant, boss, icon))
        {
            continue;
        }
#if defined RENOWN_ROBOT_TEST
        LogMessage("Renown robot test: contract %s matched %s on %s", g_ContractIds[contract], eventName, g_RobotIds[robot]);
#endif
        for (int client = 1; client <= MaxClients; client++)
        {
            if (credited[client] && RenownRobotContractFitsMerc(contract, client))
            {
                ApplyContractProgress(client, contract, 1);
            }
        }
    }
}

// The "attacker_class" filter is about the merc, not the robot: "destroy one
// as a Medic". It counts for every credited merc of that class, also one who
// assisted.
bool RenownRobotContractFitsMerc(int contract, int client)
{
    // "attacker_class" and "player_class" both mean the merc's class here.
    return RenownContractFitsMercClass(contract, client);
}

bool MatchesRenownRobotContract(int contract, const char[] eventName, int robot, int classIndex, bool giant, bool boss, const char[] icon)
{
    if (!StrEqual(g_ContractEvent[contract], eventName, false) || !MatchesText(GetModeName(), g_ContractMode[contract]) || !MatchesText(g_CurrentMap, g_ContractMap[contract]) || !MatchesText(g_CurrentMission, g_ContractMission[contract]))
    {
        return false;
    }
    for (int filter = 0; filter < RENOWN_MAX_CONTRACT_FILTERS; filter++)
    {
        if (g_ContractFilterFields[contract][filter][0] == '\0')
        {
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
        else if (IsRenownMercClassFilter(g_ContractFilterFields[contract][filter]))
        {
            // Checked for each credited merc, in RenownRobotContractFitsMerc.
            continue;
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

void SendAllRenownRobotReports()
{
    for (int client = 1; client <= MaxClients; client++)
    {
        if (IsClientInGame(client) && !IsFakeClient(client))
        {
            SendRenownRobotReport(client, false);
        }
    }
}

// Moves up to RENOWN_ROBOT_BATCH robots from "not reported" to "in the
// report". Returns false when there is nothing to report.
bool StageRenownRobotBatch(int client)
{
    int staged = 0;
    for (int robot = 0; robot < g_RobotCount && staged < RENOWN_ROBOT_BATCH; robot++)
    {
        if (g_RobotSeen[client][robot] == 0 && g_RobotDestroyed[client][robot] == 0)
        {
            continue;
        }
        g_RobotSentSeen[client][robot] = g_RobotSeen[client][robot];
        g_RobotSentDestroyed[client][robot] = g_RobotDestroyed[client][robot];
        g_RobotSeen[client][robot] = 0;
        g_RobotDestroyed[client][robot] = 0;
        staged++;
    }
    if (staged == 0)
    {
        return false;
    }
    g_RobotBatchCounter[client]++;
    g_RobotBatchSerial[client] = g_RobotBatchCounter[client];
    // The mission the counts were made on, also when the report is sent
    // again after the map changed.
    strcopy(g_RobotBatchMission[client], sizeof(g_RobotBatchMission[]), g_CurrentMission);
    if (g_RobotBatchMission[client][0] == '\0')
    {
        ResolveRenownMission(g_RobotBatchMission[client], sizeof(g_RobotBatchMission[]));
        SanitizeRunIdentifier(g_RobotBatchMission[client], sizeof(g_RobotBatchMission[]));
    }
    LowercaseRenownString(g_RobotBatchMission[client]);
    if (strlen(g_RobotBatchMission[client]) > 64)
    {
        g_RobotBatchMission[client][64] = '\0';
    }
    return true;
}

void ClearRenownRobotBatch(int client)
{
    g_RobotBatchSerial[client] = 0;
    for (int robot = 0; robot < RENOWN_MAX_ROBOTS; robot++)
    {
        g_RobotSentSeen[client][robot] = 0;
        g_RobotSentDestroyed[client][robot] = 0;
    }
}

// Sends the report that waits for an answer again, or a new one. A merc who
// is leaving cannot wait for an answer, so everything goes out at once.
void SendRenownRobotReport(int client, bool leaving)
{
#if defined _ripext_included_
    if (g_CvarRobotLog == null || !GetConVarBool(g_CvarRobotLog) || GetTime() < g_RobotMutedUntil)
    {
        return;
    }
    char url[256], token[256], serverId[64], steamId[32];
    GetConVarString(g_CvarSyncUrl, url, sizeof(url));
    GetConVarString(g_CvarSyncToken, token, sizeof(token));
    GetConVarString(g_CvarServerId, serverId, sizeof(serverId));
    if (url[0] == '\0' || token[0] == '\0' || serverId[0] == '\0' || !GetClientAuthId(client, AuthId_SteamID64, steamId, sizeof(steamId), true))
    {
        return;
    }
    ReplaceString(url, sizeof(url), "/server-sync", "/server-robots", false);

    // A leaving merc sends at most this many reports: the one that waited,
    // and what was not reported yet.
    for (int round = 0; round < 6; round++)
    {
        if (g_RobotBatchSerial[client] == 0 && !StageRenownRobotBatch(client))
        {
            return;
        }
        PostRenownRobotBatch(client, url, token, serverId, steamId, leaving);
        if (!leaving)
        {
            return;
        }
        ClearRenownRobotBatch(client);
    }
#else
    // Without REST in Pawn the counts stay on the game server and contracts
    // still progress.
    if (leaving)
    {
        ClearRenownRobotBatch(client);
    }
#endif
}

#if defined _ripext_included_
void PostRenownRobotBatch(int client, const char[] url, const char[] token, const char[] serverId, const char[] steamId, bool leaving)
{
    char map[PLATFORM_MAX_PATH], batch[64];
    GetRenownMapName(map, sizeof(map));
    int userId = GetClientUserId(client);
    FormatEx(batch, sizeof(batch), "%d-%d-%d", g_RobotBootStamp, userId, g_RobotBatchSerial[client]);

    JSONObject payload = new JSONObject();
    payload.SetString("serverId", serverId);
    payload.SetString("steamId", steamId);
    payload.SetString("map", map);
    payload.SetString("missionId", g_RobotBatchMission[client]);
    payload.SetString("batch", batch);
    payload.SetString("syncedAt", GetIsoTimestamp());
    JSONArray robots = new JSONArray();
    for (int robot = 0; robot < g_RobotCount; robot++)
    {
        if (g_RobotSentSeen[client][robot] == 0 && g_RobotSentDestroyed[client][robot] == 0)
        {
            continue;
        }
        JSONObject item = new JSONObject();
        item.SetString("id", g_RobotIds[robot]);
        item.SetString("name", g_RobotNames[robot]);
        item.SetString("class", g_RobotClassIds[g_RobotClass[robot]]);
        item.SetString("icon", g_RobotIcons[robot]);
        item.SetBool("giant", g_RobotGiant[robot]);
        item.SetBool("boss", g_RobotBoss[robot]);
        item.SetInt("seen", g_RobotSentSeen[client][robot]);
        item.SetInt("destroyed", g_RobotSentDestroyed[client][robot]);
        robots.Push(item);
        delete item;
    }
    payload.Set("robots", robots);
    delete robots;

    HTTPRequest request = new HTTPRequest(url);
    request.SetHeader("Authorization", "Bearer %s", token);
    request.SetHeader("Content-Type", "application/json");
    // The answer is matched to the merc by user ID and to the report by its
    // number, because the slot can change hands while the request is out.
    request.Post(payload, OnRenownRobotReportResponse, leaving ? 0 : ((userId << 12) | (g_RobotBatchSerial[client] & 0xFFF)));
    delete payload;
}

public void OnRenownRobotReportResponse(HTTPResponse response, any data)
{
    int status = view_as<int>(response.Status);
    int now = GetTime();
    if (status == 404 || status == 405)
    {
        // An API from before the robot log. The counts wait, and the next
        // try is later, without a log line for every wave.
        g_RobotMutedUntil = now + RENOWN_ROBOT_RETRY_SECONDS;
        LogMessage("Renown API has no robot log endpoint (HTTP %d). Asking again in %d seconds.", status, RENOWN_ROBOT_RETRY_SECONDS);
        return;
    }
    bool accepted = status >= 200 && status < 300;
    // The API will refuse this report every time, so sending it again is no use.
    bool refused = status == 400 || status == 413 || status == 422;
    if (!accepted && now - g_RobotErrorLoggedAt >= 60)
    {
        g_RobotErrorLoggedAt = now;
        LogError("Renown robot report failed with HTTP status %d%s", status, refused ? "; the report is dropped" : "; it is sent again later");
    }
    int packed = data;
    if (packed == 0 || (!accepted && !refused))
    {
        return;
    }
    int client = GetClientOfUserId(packed >> 12);
    if (client < 1 || client > MaxClients || g_RobotBatchSerial[client] == 0 || (g_RobotBatchSerial[client] & 0xFFF) != (packed & 0xFFF))
    {
        return;
    }
    ClearRenownRobotBatch(client);
    if (!accepted)
    {
        return;
    }
    AnnounceRenownRobotDiscoveries(client, response);
    // More than one report's worth was waiting.
    SendRenownRobotReport(client, false);
}

// The API answers with the robots this report put in the merc's log for the
// first time.
void AnnounceRenownRobotDiscoveries(int client, HTTPResponse response)
{
    if (!IsRenownPlayer(client) || response.Data == null)
    {
        return;
    }
    JSONObject root = view_as<JSONObject>(response.Data);
    if (!root.HasKey("discovered"))
    {
        return;
    }
    JSONArray discovered = view_as<JSONArray>(root.Get("discovered"));
    if (discovered == null)
    {
        return;
    }
    int total = discovered.Length;
    char names[256];
    int listed = 0;
    for (int index = 0; index < total && listed < RENOWN_ROBOT_NEWS_MAX; index++)
    {
        char name[RENOWN_ROBOT_NAME_LENGTH];
        if (!discovered.GetString(index, name, sizeof(name)) || name[0] == '\0')
        {
            continue;
        }
        // A name is shown as text, never as a chat color code.
        ReplaceString(name, sizeof(name), "{", "(");
        ReplaceString(name, sizeof(name), "}", ")");
        if (listed > 0)
        {
            StrCat(names, sizeof(names), ", ");
        }
        StrCat(names, sizeof(names), name);
        listed++;
    }
    delete discovered;
    if (listed == 0)
    {
        return;
    }
    if (total > listed)
    {
        RenownChat(client, "New in your Collector's Book: {value}%s{reset} and %d more.", names, total - listed);
    }
    else
    {
        RenownChat(client, "New in your Collector's Book: {value}%s{reset}.", names);
    }
}
#endif

public Action CommandRenownRobots(int client, int args)
{
    if (client < 1 || client > MaxClients || !IsClientInGame(client))
    {
        return Plugin_Handled;
    }
    int seen = 0;
    int destroyed = 0;
    for (int robot = 0; robot < g_RobotCount; robot++)
    {
        if (g_RobotSessionSeen[client][robot])
        {
            seen++;
        }
        if (g_RobotSessionDestroyed[client][robot])
        {
            destroyed++;
        }
    }
    RenownChat(client, "Since you joined: {value}%d{reset} kinds of robot met, {value}%d{reset} destroyed. Your full robot log is in the Collector's Book on {value}renown.tf{reset}.", seen, destroyed);
    return Plugin_Handled;
}

public Action CommandRenownRobotList(int client, int args)
{
    ReplyToCommand(client, "[Renown] Robot log %s, %d kinds identified, mission %s", IsRenownRobotLogActive() ? "on" : "off", g_RobotCount, g_CurrentMission);
    for (int robot = 0; robot < g_RobotCount; robot++)
    {
        ReplyToCommand(client, "[Renown] %s | %s | %s | icon %s | giant %d | boss %d", g_RobotIds[robot], g_RobotNames[robot], g_RobotClassIds[g_RobotClass[robot]], g_RobotIcons[robot], g_RobotGiant[robot], g_RobotBoss[robot]);
    }
    for (int merc = 1; merc <= MaxClients; merc++)
    {
#if defined RENOWN_ROBOT_TEST
        if (!IsRenownRobotMerc(merc))
#else
        if (!IsClientInGame(merc) || IsFakeClient(merc))
#endif
        {
            continue;
        }
        int seen = 0;
        int destroyed = 0;
        int sentSeen = 0;
        int sentDestroyed = 0;
        for (int robot = 0; robot < g_RobotCount; robot++)
        {
            seen += g_RobotSeen[merc][robot];
            destroyed += g_RobotDestroyed[merc][robot];
            sentSeen += g_RobotSentSeen[merc][robot];
            sentDestroyed += g_RobotSentDestroyed[merc][robot];
        }
        ReplyToCommand(client, "[Renown] %N: not reported %d seen, %d destroyed; awaiting answer %d seen, %d destroyed (report %d)", merc, seen, destroyed, sentSeen, sentDestroyed, g_RobotBatchSerial[merc]);
#if defined RENOWN_ROBOT_TEST
        for (int contract = 0; contract < g_ContractCount; contract++)
        {
            if (g_ContractProgress[merc][contract] > 0)
            {
                ReplyToCommand(client, "[Renown]   contract %s %d/%d%s", g_ContractIds[contract], g_ContractProgress[merc][contract], g_ContractTarget[contract], g_ContractCompleted[merc][contract] ? " done" : "");
            }
        }
#endif
    }
    return Plugin_Handled;
}
