#if defined _RENOWN_WEAPONS_JOBS_TESTS_INCLUDED
    #endinput
#endif
#define _RENOWN_WEAPONS_JOBS_TESTS_INCLUDED

// Weapon mastery: unit tests of the item jobs (RENOWN_TESTS builds only).
// Included from weapons.inc.

#if defined RENOWN_TESTS

#define RENOWN_WMJ_TEST_MAX_CHECKS 96

char g_WeaponJobTestNames[RENOWN_WMJ_TEST_MAX_CHECKS][96];
int g_WeaponJobTestFound[RENOWN_WMJ_TEST_MAX_CHECKS];
int g_WeaponJobTestExpected[RENOWN_WMJ_TEST_MAX_CHECKS];
int g_WeaponJobTestCount;

// The server suite needs stand-ins, and a failed check ends a suite at once:
// it notes every check, kicks the stand-ins, then asserts.
void NoteRenownWeaponJob(const char[] name, int found, int expected)
{
    if (g_WeaponJobTestCount < RENOWN_WMJ_TEST_MAX_CHECKS)
    {
        strcopy(g_WeaponJobTestNames[g_WeaponJobTestCount], sizeof(g_WeaponJobTestNames[]), name);
        g_WeaponJobTestFound[g_WeaponJobTestCount] = found;
        g_WeaponJobTestExpected[g_WeaponJobTestCount] = expected;
    }
    g_WeaponJobTestCount++;
}

// Notes what an item has on one counter.
void NoteRenownWeaponJobCount(const char[] name, int client, int defindex, int counter, int expected)
{
    NoteRenownWeaponJob(name, GetRenownWeaponCount(GetRenownWeaponRecord(client), defindex, counter), expected);
}

// Puts one roster item, or two, in a stand-in's loadout and empties the
// counts and effects.
void SetRenownWeaponJobLoadout(int client, int defindex, int other = -1)
{
    ResetRenownWeaponRecords();
    ResetRenownWeaponJobsClient(client);
    g_TfLoadoutDefindex[client][0] = defindex;
    g_TfLoadoutDefindex[client][1] = other;
    g_TfLoadoutCount[client] = other == -1 ? 1 : 2;
}

// Fires one real game event. False when TF2 does not know its name.
bool FireRenownWeaponJobEvent(const char[] name, const char[] field, int value, const char[] field2 = "", int value2 = 0, const char[] field3 = "", int value3 = 0, const char[] field4 = "", int value4 = 0)
{
    Event event = CreateEvent(name, true);
    if (event == null)
    {
        return false;
    }
    event.SetInt(field, value);
    if (field2[0] != '\0')
    {
        event.SetInt(field2, value2);
    }
    if (field3[0] != '\0')
    {
        event.SetInt(field3, value3);
    }
    if (field4[0] != '\0')
    {
        event.SetInt(field4, value4);
    }
    event.Fire(true);
    return true;
}

// A robot's death by the merc, straight into the counting.
void KillRenownWeaponJobRobot(int merc, int robot, const char[] weapon, int defindex = -1, int critType = 0, int customKill = 0)
{
    Event event = CreateEvent("player_death", true);
    event.SetInt("userid", GetClientUserId(robot));
    event.SetInt("attacker", GetClientUserId(merc));
    event.SetString("weapon", weapon);
    event.SetInt("weapon_def_index", defindex);
    event.SetInt("crit_type", critType);
    event.SetInt("customkill", customKill);
    HandleRenownWeaponEvent(event, "player_death");
    event.Cancel();
}

// Sends one of TF2's two-byte user messages to the first client in it.
bool SendRenownWeaponJobMessage(const char[] name, int first, int second)
{
    UserMsg message = GetUserMessageId(name);
    if (message == INVALID_MESSAGE_ID)
    {
        return false;
    }
    int players[1];
    players[0] = first;
    BfWrite data = UserMessageToBfWrite(StartMessageEx(message, players, 1));
    data.WriteByte(first);
    data.WriteByte(second);
    EndMessage();
    return true;
}

// The stand-ins of every suite before this one are kicked but keep their
// slots until the next frame, which fills the server. Only the last
// suites call this, so they can go now.
void FreeRenownWeaponJobSlots()
{
    for (int client = 1; client <= MaxClients; client++)
    {
        if (IsClientInGame(client) && IsFakeClient(client) && IsClientInKickQueue(client))
        {
            KickClientEx(client, "Renown test");
        }
    }
}

int CreateRenownWeaponJobClient(const char[] name, TFTeam team, TFClassType class)
{
    // MvM keeps RED to six mercs; the stand-ins need room (exp_tests.inc).
    OpenRenownTestRed();
    int client = CreateFakeClient(name);
    if (client <= 0)
    {
        return 0;
    }
    ChangeClientTeam(client, view_as<int>(team));
    if (GetClientTeam(client) != view_as<int>(team))
    {
        SetEntProp(client, Prop_Send, "m_iTeamNum", view_as<int>(team));
    }
    TF2_SetPlayerClass(client, class);
    TF2_RespawnPlayer(client);
    return client;
}

// The item of an index, and what each item's job is.
public void RenownTest_WeaponJobs()
{
    AssertEq("20 counters", RENOWN_WM_COUNTERS, 20);
    AssertEq("a Rocket Launcher has no job", GetRenownWeaponItem(18), RENOWN_WMI_NONE);
    AssertEq("a hat has no job", GetRenownWeaponItem(126), RENOWN_WMI_NONE);
    AssertEq("no item", GetRenownWeaponItem(-1), RENOWN_WMI_NONE);
    AssertEq("Jarate (58)", GetRenownWeaponItem(58), RENOWN_WMI_JARATE);
    AssertEq("Mad Milk (222)", GetRenownWeaponItem(222), RENOWN_WMI_MAD_MILK);
    AssertEq("Dead Ringer (59)", GetRenownWeaponItem(59), RENOWN_WMI_DEAD_RINGER);
    AssertEq("Gunslinger (142)", GetRenownWeaponItem(142), RENOWN_WMI_GUNSLINGER);
    AssertEq("Wrench (7)", GetRenownWeaponItem(7), RENOWN_WMI_WRENCH);
    AssertEq("Wrench with a name (197)", GetRenownWeaponItem(197), RENOWN_WMI_WRENCH);

    AssertTrue("Chargin' Targe charges", GetRenownWeaponItemEffect(RENOWN_WMI_CHARGIN_TARGE) == WeaponEffect_Charge);
    AssertTrue("Gunboats rocket jump", GetRenownWeaponItemEffect(RENOWN_WMI_GUNBOATS) == WeaponEffect_RocketJump);
    AssertTrue("the Dead Ringer has no effect", GetRenownWeaponItemEffect(RENOWN_WMI_DEAD_RINGER) == WeaponEffect_None);
    AssertTrue("a taunt is no effect", GetRenownWeaponConditionEffect(TFCond_Taunting) == WeaponEffect_None);

    AssertTrue("a sentry gun's kill", IsRenownWeaponSentryKill("obj_sentrygun3", 0));
    AssertTrue("a mini-sentry's kill", IsRenownWeaponSentryKill("obj_minisentry", 0));
    AssertTrue("a steered sentry's kill", IsRenownWeaponSentryKill("wrangler_kill", 0));
    AssertFalse("a shotgun's kill", IsRenownWeaponSentryKill("shotgun_primary", 0));
    AssertTrue("the Gunslinger owns its mini-sentry", DoesRenownWeaponItemOwnSentryKill(RENOWN_WMI_GUNSLINGER, "obj_minisentry", false));
    AssertFalse("not a full-size one", DoesRenownWeaponItemOwnSentryKill(RENOWN_WMI_GUNSLINGER, "obj_sentrygun", false));
    AssertTrue("the PDA owns every one", DoesRenownWeaponItemOwnSentryKill(RENOWN_WMI_CONSTRUCTION_PDA, "obj_minisentry", false));
    AssertFalse("the Wrangler none it does not steer", DoesRenownWeaponItemOwnSentryKill(RENOWN_WMI_WRANGLER, "obj_sentrygun", false));
    AssertTrue("blocked damage counts by the hundred", IsRenownWeaponHealthCounter(RENOWN_WM_BLOCKED));
    AssertTrue("repaired health too", IsRenownWeaponHealthCounter(RENOWN_WM_REPAIRED));
    AssertFalse("a use counts whole", IsRenownWeaponHealthCounter(RENOWN_WM_USES));
}

#include "renown/weapons_jobs_server_tests.inc"
#endif
