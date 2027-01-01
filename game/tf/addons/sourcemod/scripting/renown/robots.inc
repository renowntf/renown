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
//     "giant-rapid-fire-soldier". A robot without a name ("TFBot", or
//     "Heavyweapons" for a Heavy) is its class: "scout". A Tank is "tank".
//     The API and the site use the same rule (robotIdFromName in
//     packages/game-data/src/robot-log.ts).
//   - Seen: a robot arrived while the merc was on the defending team, or the
//     merc damaged one of a kind they had not met since joining (they joined
//     after it arrived). The first one unlocks it in the Collector's Book.
//   - Destroyed: the robot was killed by the defenders and the merc got the
//     kill or the assist, or damaged it before it died.
//
// Contracts can name a robot. Events "renown_robot_destroyed" and
// "renown_robot_seen", with the filters "robot" (the id), "robot_class",
// "robot_icon", "giant" and "boss" ("1" or "0"), "charge" (destroyed only:
// "stock", "overcharged", "megacharged" or "chaos"), "wave", "side" ("attack" on
// an Attack on Teufort Attack mission, else "defend"), and "attacker_class"
// (the class the credited merc is playing).
//
// Counts go to the API as additions since the last report, at the end of
// each wave, with the regular sync, and when a merc leaves. A report that got
// no answer is sent again under the same batch name, so the API counts it
// once. The report of a merc who left waits for that in robots_kept.inc.
//
// A Halloween boss (bosses.inc) is kept in the same list and goes out in the
// same report, under the class "halloween" and an id that starts with
// "halloween-". The Collector's Book shows it on its own page. Robot
// contracts never count it: it has its own event, "renown_boss_defeated".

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
// A Halloween boss: RENOWN_BOSS_LOG_CLASS in bosses.inc is the same number.
#define RENOWN_ROBOT_CLASS_HALLOWEEN 11
// No robot may take an id of a Halloween boss. Keep in step with
// HALLOWEEN_BOSS_ID_PREFIX in halloween-bosses.ts.
#define RENOWN_ROBOT_HALLOWEEN_PREFIX "halloween-"
#define RENOWN_ROBOT_RETRY_SECONDS 300
#define RENOWN_ROBOT_NEWS_MAX 4
#define RENOWN_ROBOT_DEATHFLAG_FEIGN 32
// Tanks on the field at once whose hits are kept apart.
#define RENOWN_ROBOT_TANKS 16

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

// Indexed by TFClassType, RENOWN_ROBOT_CLASS_TANK for the Tank and
// RENOWN_ROBOT_CLASS_HALLOWEEN for a Halloween boss.
char g_RobotClassIds[12][] = { "", "scout", "sniper", "soldier", "demoman", "medic", "heavy", "pyro", "spy", "engineer", "tank", "halloween" };
char g_RobotClassLabels[12][] = { "", "Scout", "Sniper", "Soldier", "Demoman", "Medic", "Heavy", "Pyro", "Spy", "Engineer", "Tank", "Halloween boss" };

// The robot in a client slot: its place in the list, or -1. The class, icon
// and flags are the robot's own, because two robots can share a name.
int g_RobotOfClient[MAXPLAYERS + 1];
int g_RobotClientClass[MAXPLAYERS + 1];
bool g_RobotClientGiant[MAXPLAYERS + 1];
bool g_RobotClientBoss[MAXPLAYERS + 1];
char g_RobotClientIcon[MAXPLAYERS + 1][RENOWN_ROBOT_ICON_LENGTH];
// [robot][merc]: the merc damaged this robot since it spawned.
bool g_RobotHitBy[MAXPLAYERS + 1][MAXPLAYERS + 1];
// The Tanks on the field, by entity reference (0 is a free place), and per
// merc a bit for each place they damaged.
int g_RobotTankRefs[RENOWN_ROBOT_TANKS];
int g_RobotTankHits[MAXPLAYERS + 1];
// The place of the Tank damaged last, or -1.
int g_RobotTankLast = -1;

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
    RegAdminCmd("sm_renown_robots", CommandRenownRobotList, ADMFLAG_GENERIC, "List every robot the server has identified, and what waits to be reported");
    g_RobotBootStamp = GetTime();
    for (int client = 0; client <= MAXPLAYERS; client++)
    {
        g_RobotOfClient[client] = -1;
    }
    // Weapon mastery counts the same robots and reports with this log.
    InitRenownWeapons();
}

bool IsRenownRobotLogActive()
{
    return g_CvarRobotLog != null && GetConVarBool(g_CvarRobotLog) && IsRenownMvmRuntime();
}

bool IsRenownRobotClient(int client)
{
    return client >= 1 && client <= MaxClients && IsClientInGame(client) && IsFakeClient(client) && GetClientTeam(client) == RenownRobotTeam();
}

// A merc the log counts for. A test build (spcomp RENOWN_ROBOT_TEST=1) also
// counts for the defenders' bots, so the log can be tried without players.
bool IsRenownRobotMerc(int client)
{
#if defined RENOWN_ROBOT_TEST
    return client >= 1 && client <= MaxClients && IsClientInGame(client) && GetClientTeam(client) == RenownMercTeam();
#else
    // The mercs' team: RED, or BLU on an Attack mission (aot_side.inc).
    return IsRenownPlayer(client) && GetClientTeam(client) == RenownMercTeam();
#endif
}

// The list is emptied between maps once it is nearly full, and only when no
// merc has a count that still names a place in it.
void RenownRobotsMapStart()
{
    g_RobotListFullLogged = false;
    ResetRenownChargeMasteryLog();
    ResetRenownTankHits();
    // A robot of the last map no longer holds its bomb (mvm_stats.inc).
    ResetRenownMvmBombs();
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
    g_RobotTankHits[client] = 0;
    ResetRenownWeaponClient(client);
    // g_RobotBatchCounter goes on: a map change comes here too and keeps the
    // user ID, and the API counts each batch name only once.
    g_RobotBatchSerial[client] = 0;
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
    OnRenownWeaponClientDisconnect(client);
    ResetRenownRobotClient(client);
    ResetRenownBossClient(client);
}

// Called for every game event the plugin hooks, before the stats are counted.
void HandleRenownRobotEvent(Event event, const char[] name)
{
    // Weapon mastery (weapons.inc) reads the same deaths, heals and charges,
    // and counts a mission's clears before the report below goes out.
    HandleRenownWeaponEvent(event, name);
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
            MeetRenownRobotByDamage(attacker, g_RobotOfClient[victim]);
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
        ResetRenownTankHits();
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

#include "renown/robots_identify.inc"

#include "renown/robots_counts.inc"

#include "renown/robots_report.inc"

// The robot kinds a merc met and destroyed since joining. !robots opens Live
// match, which shows them (menu_more.inc).
void CountRenownSessionRobots(int client, int &seen, int &destroyed)
{
    seen = 0;
    destroyed = 0;
    if (client < 1 || client > MaxClients)
    {
        return;
    }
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
}

public Action CommandRenownRobotList(int client, int args)
{
    RenownReply(client, "Sent to your console");
    RenownConsole(client, "Robot log %s, %d kinds identified, mission %s", IsRenownRobotLogActive() ? "on" : "off", g_RobotCount, g_CurrentMission);
    for (int robot = 0; robot < g_RobotCount; robot++)
    {
        RenownConsole(client, "%s | %s | %s | icon %s | giant %d | boss %d", g_RobotIds[robot], g_RobotNames[robot], g_RobotClassIds[g_RobotClass[robot]], g_RobotIcons[robot], g_RobotGiant[robot], g_RobotBoss[robot]);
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
        RenownConsole(client, "%N: not reported %d seen, %d destroyed; awaiting answer %d seen, %d destroyed (report %d)", merc, seen, destroyed, sentSeen, sentDestroyed, g_RobotBatchSerial[merc]);
#if defined RENOWN_ROBOT_TEST
        for (int contract = 0; contract < g_ContractCount; contract++)
        {
            if (g_ContractProgress[merc][contract] > 0)
            {
                RenownConsole(client, "  contract %s %d/%d%s", g_ContractIds[contract], g_ContractProgress[merc][contract], g_ContractTarget[contract], g_ContractCompleted[merc][contract] ? " done" : "");
            }
        }
#endif
    }
    return Plugin_Handled;
}
