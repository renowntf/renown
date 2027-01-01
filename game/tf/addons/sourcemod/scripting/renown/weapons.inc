#if defined _RENOWN_WEAPONS_INCLUDED
    #endinput
#endif
#define _RENOWN_WEAPONS_INCLUDED

// Weapon mastery: what each merc does with each weapon. The rules are in
// packages/game-data/src/weapon-mastery.ts and the files it names; this file
// only counts.
//
// Per merc (by Steam ID) and per item definition index, the plugin counts
// the WEAPON_COUNTERS of weapon-counters.ts:
//   - kills, giants, crits, headshots, backstabs, busters: the robot the merc
//     killed (the killing blow), for the weapon named by player_death;
//   - tankDamage: damage to a Tank, for the weapon that dealt it;
//   - worn, wornGiants: every robot the merc killed, with anything, for every
//     weapon in their loadout (tf_loadout.inc);
//   - healing: player_healed, for the healer's active weapon;
//   - charges: an UberCharge (the Medic's secondary) or a banner (the
//     Soldier's secondary);
//   - clears: a mission won, for every weapon in the loadout;
//   - allies, uses, covered, saves, blocked, boosted, sentryKills, repaired:
//     the jobs of banners, shields, boots, lunchboxes, jars, watches, sappers
//     and wrenches (weapons_jobs.inc).
// Only indexes of roster weapons count (weapons_table.inc, written by
// tools/weapon-defindexes.ts). A Festive or reskinned copy is sent under its
// own index; the API knows which weapon it is.
//
// The counts go to the API as additions, at the moments the robot log
// reports (robots.inc), in one report for every merc. The API keeps the
// totals, works out the ranks and answers with the new ones; this file pays
// their XP once and tells the server.
//
// renown_weapon_mastery 0 turns counting and reporting off.

// Keep in step with WEAPON_COUNTERS and WEAPON_REPORT_CAPS in
// weapon-counters.ts (weapon-mastery-plugin.test.ts checks it). The report carries
// the number of counters: from WEAPON_JOB_COUNTERS on, the API puts the
// progress made under the older rules on record, once per merc and weapon.
#define RENOWN_WM_COUNTERS 20
#define RENOWN_WM_KILLS 0
#define RENOWN_WM_GIANTS 1
#define RENOWN_WM_CRITS 2
#define RENOWN_WM_HEADSHOTS 3
#define RENOWN_WM_BACKSTABS 4
#define RENOWN_WM_BUSTERS 5
#define RENOWN_WM_TANK_DAMAGE 6
#define RENOWN_WM_WORN 7
#define RENOWN_WM_WORN_GIANTS 8
#define RENOWN_WM_HEALING 9
#define RENOWN_WM_CHARGES 10
#define RENOWN_WM_CLEARS 11
#define RENOWN_WM_ALLIES 12
#define RENOWN_WM_USES 13
#define RENOWN_WM_COVERED 14
#define RENOWN_WM_SAVES 15
#define RENOWN_WM_BLOCKED 16
#define RENOWN_WM_BOOSTED 17
#define RENOWN_WM_SENTRY_KILLS 18
#define RENOWN_WM_REPAIRED 19
// Keep in step with WEAPON_REPORT_MAX_WEAPONS.
#define RENOWN_WM_REPORT_WEAPONS 24
// Mercs in one report; the rest go in the next one.
#define RENOWN_WM_REPORT_PLAYERS 12
// Mercs with counts waiting, also ones who left, and weapons per merc.
#define RENOWN_WM_RECORDS 40
#define RENOWN_WM_SLOTS 40
#define RENOWN_WM_STEAMID_LENGTH 24
// A count waits at most this many reports' worth (cap times this).
#define RENOWN_WM_HOLD_REPORTS 4
// 12 mercs of 24 weapons of every counter at its cap fit in this.
#define RENOWN_WM_BODY_LENGTH 98304
#define RENOWN_WM_RETRY_SECONDS 300
// A report with no answer after this long is sent again.
#define RENOWN_WM_ANSWER_SECONDS 60
// A report the API never takes is dropped after this many tries. A try
// that met an API that was away does not count (IsRenownApiLaterStatus in
// http.inc).
#define RENOWN_WM_MAX_TRIES 30
// Keep in step with WEAPON_NEWS_MAX. The highest XP of one rank is the
// Mann Co. Arsenal's 10,000; this only stops a broken answer.
#define RENOWN_WM_NEWS_MAX 8
#define RENOWN_WM_XP_CAP 10000
#define RENOWN_WM_PAID_MAX 4096
#define RENOWN_WM_DEATHFLAG_FEIGN 32
#define RENOWN_WM_CUSTOM_HEADSHOT 1
#define RENOWN_WM_CUSTOM_BACKSTAB 2
#define RENOWN_WM_CUSTOM_HEADSHOT_DECAPITATION 51

// What FinishRenownWeaponReport did with an answer.
#define RENOWN_WM_ANSWER_STALE 0
#define RENOWN_WM_ANSWER_KEPT 1
#define RENOWN_WM_ANSWER_ACCEPTED 2
#define RENOWN_WM_ANSWER_DROPPED 3

char g_WeaponMasteryCounterNames[RENOWN_WM_COUNTERS][] = { "kills", "giants", "crits", "headshots", "backstabs", "busters", "tankDamage", "worn", "wornGiants", "healing", "charges", "clears", "allies", "uses", "covered", "saves", "blocked", "boosted", "sentryKills", "repaired" };
int g_WeaponMasteryCounterCaps[RENOWN_WM_COUNTERS] = { 1500, 300, 1500, 1500, 500, 60, 1000000, 2000, 300, 400000, 120, 3, 1000, 600, 1500, 100, 400000, 1500, 2000, 200000 };

ConVar g_CvarWeaponMastery;

// A record is one merc's counts, kept by Steam ID so a merc who left is
// still reported. The user ID of the merc while they are here, 0 after.
char g_WeaponMasterySteamId[RENOWN_WM_RECORDS][RENOWN_WM_STEAMID_LENGTH];
int g_WeaponMasteryUserId[RENOWN_WM_RECORDS];
// Per record and weapon: the index (-1 for none), what is not reported yet,
// and what is in the report that waits for the API's answer.
int g_WeaponMasteryDefindex[RENOWN_WM_RECORDS][RENOWN_WM_SLOTS];
int g_WeaponMasteryCount[RENOWN_WM_RECORDS][RENOWN_WM_SLOTS][RENOWN_WM_COUNTERS];
int g_WeaponMasterySent[RENOWN_WM_RECORDS][RENOWN_WM_SLOTS][RENOWN_WM_COUNTERS];
int g_WeaponMasteryRecordOfClient[MAXPLAYERS + 1];

// The report that waits for an answer: its number (0 for none), its id,
// when it went out (0 when it is not out), and how often it was sent.
int g_WeaponMasteryReportSerial;
int g_WeaponMasteryReportCounter;
char g_WeaponMasteryReportId[48];
int g_WeaponMasteryReportSentAt;
int g_WeaponMasteryReportTries;
#if defined _ripext_included_
char g_WeaponMasteryBody[RENOWN_WM_BODY_LENGTH];
#endif

int g_WeaponMasteryBootStamp;
int g_WeaponMasteryMutedUntil;
int g_WeaponMasteryErrorLoggedAt;
bool g_WeaponMasteryFullLogged;
// "<steamId>|<key>" of every rank paid since the plugin started, so an
// answer that comes twice pays once.
StringMap g_WeaponMasteryPaid;

// Called from InitRenownRobots.
void InitRenownWeapons()
{
    g_CvarWeaponMastery = CreateConVar("renown_weapon_mastery", "1", "Count what each merc does with each weapon and report it for weapon mastery ranks", FCVAR_NOTIFY, true, 0.0, true, 1.0);
    RegAdminCmd("sm_renown_weapons", CommandRenownWeapons, ADMFLAG_GENERIC, "Show the weapon mastery counts that wait to be reported");
    // Not one of the contract events; a contract that names it is counted
    // there, never here.
    HookEventEx("deploy_buff_banner", Event_RenownWeaponBanner, EventHookMode_Post);
    InitRenownWeaponJobs();
#if defined RENOWN_TESTS
    // Every class's weapons in game (mastery_live_tests.inc).
    InitRenownMasteryLiveTests();
#endif
    g_WeaponMasteryBootStamp = GetTime();
    g_WeaponMasteryPaid = new StringMap();
    ResetRenownWeaponRecords();
    for (int client = 0; client <= MAXPLAYERS; client++)
    {
        g_WeaponMasteryRecordOfClient[client] = -1;
    }
}

bool IsRenownWeaponMasteryActive()
{
    // Off with sv_cheats on: nothing counts (cheats_guard.inc).
    return g_CvarWeaponMastery != null && GetConVarBool(g_CvarWeaponMastery) && IsRenownMvmRuntime() && !IsRenownProgressPaused(0);
}

void ResetRenownWeaponRecords()
{
    for (int record = 0; record < RENOWN_WM_RECORDS; record++)
    {
        ClearRenownWeaponRecord(record);
    }
    g_WeaponMasteryReportSerial = 0;
    g_WeaponMasteryReportId[0] = '\0';
    g_WeaponMasteryReportSentAt = 0;
    g_WeaponMasteryReportTries = 0;
    for (int client = 0; client <= MAXPLAYERS; client++)
    {
        g_WeaponMasteryRecordOfClient[client] = -1;
    }
}

void ClearRenownWeaponRecord(int record)
{
    g_WeaponMasterySteamId[record][0] = '\0';
    g_WeaponMasteryUserId[record] = 0;
    for (int slot = 0; slot < RENOWN_WM_SLOTS; slot++)
    {
        g_WeaponMasteryDefindex[record][slot] = -1;
        for (int counter = 0; counter < RENOWN_WM_COUNTERS; counter++)
        {
            g_WeaponMasteryCount[record][slot][counter] = 0;
            g_WeaponMasterySent[record][slot][counter] = 0;
        }
    }
}

// From ResetRenownRobotClient: the slot is someone else now. The record
// stays until its counts are reported.
void ResetRenownWeaponClient(int client)
{
    if (client < 0 || client > MAXPLAYERS)
    {
        return;
    }
    int record = g_WeaponMasteryRecordOfClient[client];
    if (record != -1 && g_WeaponMasteryUserId[record] != 0 && GetClientOfUserId(g_WeaponMasteryUserId[record]) == client)
    {
        g_WeaponMasteryUserId[record] = 0;
    }
    g_WeaponMasteryRecordOfClient[client] = -1;
    ResetRenownWeaponJobsClient(client);
}

#include "renown/weapons_records.inc"

#include "renown/weapons_counts.inc"

#include "renown/weapons_jobs.inc"

#include "renown/weapons_jobs_health.inc"

#include "renown/weapons_jobs_events.inc"

#include "renown/weapons_report.inc"

#include "renown/weapons_send.inc"

// ---- Admin ------------------------------------------------------------------

public Action CommandRenownWeapons(int client, int args)
{
    RenownReply(client, "Sent to your console");
    RenownConsole(client, "Weapon mastery %s, %d roster indexes, report waiting: %s", IsRenownWeaponMasteryActive() ? "on" : "off", RENOWN_WEAPON_DEFINDEX_COUNT, g_WeaponMasteryReportSerial != 0 ? g_WeaponMasteryReportId : "none");
    for (int record = 0; record < RENOWN_WM_RECORDS; record++)
    {
        if (g_WeaponMasterySteamId[record][0] == '\0')
        {
            continue;
        }
        int weapons = 0;
        int kills = 0;
        int worn = 0;
        for (int slot = 0; slot < RENOWN_WM_SLOTS; slot++)
        {
            if (g_WeaponMasteryDefindex[record][slot] == -1 || IsRenownWeaponSlotEmpty(record, slot))
            {
                continue;
            }
            weapons++;
            kills += g_WeaponMasteryCount[record][slot][RENOWN_WM_KILLS] + g_WeaponMasterySent[record][slot][RENOWN_WM_KILLS];
            worn += g_WeaponMasteryCount[record][slot][RENOWN_WM_WORN] + g_WeaponMasterySent[record][slot][RENOWN_WM_WORN];
        }
        RenownConsole(client, "%s%s: %d weapons, %d kills, %d worn", g_WeaponMasterySteamId[record], g_WeaponMasteryUserId[record] != 0 ? "" : " (left)", weapons, kills, worn);
    }
    return Plugin_Handled;
}

#include "renown/weapons_tests.inc"
#include "renown/weapons_jobs_tests.inc"
