#if defined _RENOWN_AOT_SIDE_TESTS_INCLUDED
    #endinput
#endif
#define _RENOWN_AOT_SIDE_TESTS_INCLUDED

// The side of an AOT mission (#177): unit tests (test build only, run from
// tests.inc). Included from tests.inc.

#if defined RENOWN_TESTS
#include <testing>
#include "renown/aot_win_tests.inc"
#include "renown/invasion_wave_time_tests.inc"

public void RenownTest_AotSide()
{
    char value[16];
    AssertTrue("attack is a side", IsRenownAotSideName("attack"));
    AssertTrue("defend is a side", IsRenownAotSideName("defend"));
    AssertFalse("blu is no side", IsRenownAotSideName("blu"));
    AssertFalse("empty is no side", IsRenownAotSideName(""));

    // Defend: RED only, team settings that start RED, no side vote.
    char defend[RENOWN_AOT_SIDE_CVARS][8] = {"red", "attack", "0", "defend"};
    char attack[RENOWN_AOT_SIDE_CVARS][8] = {"blu", "attack", "0", "team"};
    for (int index = 0; index < RENOWN_AOT_SIDE_CVARS; index++)
    {
        GetRenownAotSideCvarValue("defend", index, value, sizeof(value));
        AssertStrEq(g_RenownAotSideCvarNames[index], value, defend[index]);
        GetRenownAotSideCvarValue("attack", index, value, sizeof(value));
        AssertStrEq(g_RenownAotSideCvarNames[index], value, attack[index]);
    }
    AssertStrEq("aot_mode is written last", g_RenownAotSideCvarNames[RENOWN_AOT_SIDE_CVARS - 1], "aot_mode");
    AssertEq("a side setting is found by name", FindRenownAotSideCvar("AOT_TEAM_VOTE"), 2);
    AssertEq("another cvar is no side setting", FindRenownAotSideCvar("aot_attack_time"), -1);

    RenownTest_AotSideForMap();
    RenownTest_AotSideCommands();
    RenownTest_AotSideParse();
    RenownTest_AotSideLock();
    RenownTest_AotSideTeams();
    RenownTest_AotSideOnMvm();
    RenownTest_InvasionWaveTime();
}

// An MvM map after an Invasion: Defend again, and the next AOT map does not
// take the old map's side (#697).
void RenownTest_AotSideOnMvm()
{
    char side[RENOWN_AOT_SIDE_LENGTH], map[PLATFORM_MAX_PATH];
    strcopy(side, sizeof(side), g_RenownAotSide);
    strcopy(map, sizeof(map), g_RenownAotSideMap);
    strcopy(g_RenownAotSide, sizeof(g_RenownAotSide), "attack");
    strcopy(g_RenownAotSideMap, sizeof(g_RenownAotSideMap), "cp_badlands");
    ForgetRenownAotSideOnMvm(false);
    AssertStrEq("an AOT map keeps Attack", g_RenownAotSide, "attack");
    ForgetRenownAotSideOnMvm(true);
    AssertStrEq("an MvM map is Defend", g_RenownAotSide, "defend");
    AssertStrEq("and forgets the Attack map", g_RenownAotSideMap, "");
    strcopy(g_RenownAotSide, sizeof(g_RenownAotSide), side);
    strcopy(g_RenownAotSideMap, sizeof(g_RenownAotSideMap), map);
}

// The mercs' team follows AOT's human team (#268): BLU on an Attack
// mission, so a BLU merc is paid, counted and credited as a RED one is in
// a Defend mission (IsRenownLiveMerc, wave credit, credits); RED anywhere
// else.
void RenownTest_AotSideTeams()
{
    char side[RENOWN_AOT_SIDE_LENGTH];
    strcopy(side, sizeof(side), g_RenownAotSide);
    bool runtime = g_RenownAotRuntime;

    g_RenownAotRuntime = true;
    strcopy(g_RenownAotSide, sizeof(g_RenownAotSide), "attack");
    AssertTrue("an AOT Attack mission is Attack", IsRenownAotAttack());
    AssertEq("on Attack the mercs are BLU", RenownMercTeam(), view_as<int>(TFTeam_Blue));
    AssertEq("on Attack the robots are RED", RenownRobotTeam(), view_as<int>(TFTeam_Red));
    strcopy(g_RenownAotSide, sizeof(g_RenownAotSide), "defend");
    AssertFalse("Defend is no Attack", IsRenownAotAttack());
    AssertEq("on Defend the mercs are RED", RenownMercTeam(), view_as<int>(TFTeam_Red));
    AssertEq("on Defend the robots are BLU", RenownRobotTeam(), view_as<int>(TFTeam_Blue));
    g_RenownAotRuntime = false;
    strcopy(g_RenownAotSide, sizeof(g_RenownAotSide), "attack");
    if (!IsRenownAotMap())
    {
        AssertFalse("a side left over off AOT is no Attack", IsRenownAotAttack());
        AssertEq("off AOT the mercs are RED", RenownMercTeam(), view_as<int>(TFTeam_Red));
    }

    // AOT not running: the heartbeat names no mission, so the queue never
    // takes the map alone for one (#157). Running: the mission it loaded.
    char popfile[RENOWN_MAX_RUN_MISSION], mission[RENOWN_MAX_RUN_MISSION];
    strcopy(popfile, sizeof(popfile), g_RenownAotPopfile);
    bool logged = g_RenownAotMissingLogged;
    g_RenownAotMissingLogged = true;
    strcopy(g_RenownAotPopfile, sizeof(g_RenownAotPopfile), "ctf_2fort_aot1.pop");
    GetRenownAotHeartbeatMission(mission, sizeof(mission));
    AssertStrEq("AOT not running: no mission in the heartbeat", mission, "");
    g_RenownAotRuntime = true;
    GetRenownAotHeartbeatMission(mission, sizeof(mission));
    AssertStrEq("AOT running: the mission it loaded", mission, "ctf_2fort_aot1-pop");
    strcopy(g_RenownAotPopfile, sizeof(g_RenownAotPopfile), popfile);
    g_RenownAotMissingLogged = logged;

    strcopy(g_RenownAotSide, sizeof(g_RenownAotSide), side);
    g_RenownAotRuntime = runtime;
}

void RenownTest_AotSideForMap()
{
    char pendingMap[PLATFORM_MAX_PATH], pendingLevel[PLATFORM_MAX_PATH], pendingSide[RENOWN_AOT_SIDE_LENGTH];
    char side[RENOWN_AOT_SIDE_LENGTH], sideMap[PLATFORM_MAX_PATH], found[RENOWN_AOT_SIDE_LENGTH];
    strcopy(pendingMap, sizeof(pendingMap), g_PlaylistPendingMap);
    strcopy(pendingLevel, sizeof(pendingLevel), g_PlaylistPendingLevel);
    strcopy(pendingSide, sizeof(pendingSide), g_PlaylistPendingAotSide);
    strcopy(side, sizeof(side), g_RenownAotSide);
    strcopy(sideMap, sizeof(sideMap), g_RenownAotSideMap);

    strcopy(g_PlaylistPendingMap, sizeof(g_PlaylistPendingMap), "cp_badlands");
    strcopy(g_PlaylistPendingLevel, sizeof(g_PlaylistPendingLevel), "cp_badlands");
    strcopy(g_PlaylistPendingAotSide, sizeof(g_PlaylistPendingAotSide), "attack");
    strcopy(g_RenownAotSide, sizeof(g_RenownAotSide), "defend");
    strcopy(g_RenownAotSideMap, sizeof(g_RenownAotSideMap), "cp_foundry");
    GetRenownAotSideFor("CP_BADLANDS", found, sizeof(found));
    AssertStrEq("the map the playlist sent plays its side", found, "attack");
    GetRenownAotSideFor("ctf_2fort", found, sizeof(found));
    AssertStrEq("another new map plays Defend", found, "defend");
    strcopy(g_RenownAotSide, sizeof(g_RenownAotSide), "attack");
    GetRenownAotSideFor("cp_foundry", found, sizeof(found));
    AssertStrEq("a reload keeps the running side", found, "attack");
    g_PlaylistPendingAotSide[0] = '\0';
    strcopy(g_RenownAotSideMap, sizeof(g_RenownAotSideMap), "cp_badlands");
    GetRenownAotSideFor("cp_badlands", found, sizeof(found));
    AssertStrEq("the same map with no side sent keeps its side", found, "attack");
    g_PlaylistPendingMap[0] = '\0';
    g_RenownAotSideMap[0] = '\0';
    GetRenownAotSideFor("cp_badlands", found, sizeof(found));
    AssertStrEq("nothing known: Defend", found, "defend");

    strcopy(g_PlaylistPendingMap, sizeof(g_PlaylistPendingMap), pendingMap);
    strcopy(g_PlaylistPendingLevel, sizeof(g_PlaylistPendingLevel), pendingLevel);
    strcopy(g_PlaylistPendingAotSide, sizeof(g_PlaylistPendingAotSide), pendingSide);
    strcopy(g_RenownAotSide, sizeof(g_RenownAotSide), side);
    strcopy(g_RenownAotSideMap, sizeof(g_RenownAotSideMap), sideMap);
}

void RenownTest_AotSideCommands()
{
    AssertTrue("no side vote", IsRenownAotSideCommandBlocked("sm_side", "defend", true));
    AssertTrue("no admin side switch", IsRenownAotSideCommandBlocked("SM_AOT_SIDE", "attack", true));
    AssertTrue("no BLU in a Defend mission", IsRenownAotSideCommandBlocked("sm_blu", "defend", true));
    AssertTrue("no BLU command in an Attack mission", IsRenownAotSideCommandBlocked("sm_blu", "attack", true));
    AssertFalse("RED in a Defend mission is the side itself", IsRenownAotSideCommandBlocked("sm_red", "defend", true));
    AssertTrue("no RED in an Attack mission", IsRenownAotSideCommandBlocked("sm_red", "attack", true));
    AssertFalse("other commands run", IsRenownAotSideCommandBlocked("sm_mission", "defend", true));
    AssertFalse("nothing is blocked off AOT", IsRenownAotSideCommandBlocked("sm_side", "defend", false));
    char line[160];
    FormatRenownAotSideNotice("defend", line, sizeof(line));
    AssertTrue("the Defend line names RED", StrContains(line, "Defend") != -1 && StrContains(line, "RED") != -1);
    FormatRenownAotSideNotice("attack", line, sizeof(line));
    AssertTrue("the Attack line names BLU", StrContains(line, "Attack") != -1 && StrContains(line, "BLU") != -1);
}

void RenownTest_AotSideParse()
{
#if defined _ripext_included_
    RenownPlaylistSnapshot snapshot, target;
    char reason[128];
    JSONObject root = JSONObject.FromString("{\"inWindow\":true,\"mode\":\"expedition\",\"aotSide\":\"defend\",\"next\":{\"mapId\":\"cp_badlands\",\"aotSide\":\"attack\"}}");
    AssertTrue("an answer with sides parses", ParseRenownPlaylistJson(root, 0, snapshot, reason, sizeof(reason)));
    delete root;
    AssertStrEq("the side of this map", snapshot.aotSide, "defend");
    AssertStrEq("the side of the next map", snapshot.nextAotSide, "attack");
    CopyRenownPlaylistSchedule(target, snapshot);
    AssertStrEq("the next side is copied with the schedule", target.nextAotSide, "attack");
    root = JSONObject.FromString("{\"inWindow\":true,\"mode\":\"expedition\",\"aotSide\":\"sideways\",\"next\":{\"mapId\":\"mvm_decoy\",\"aotSide\":null}}");
    AssertTrue("an answer without sides parses", ParseRenownPlaylistJson(root, 0, snapshot, reason, sizeof(reason)));
    delete root;
    AssertStrEq("an unknown side is none", snapshot.aotSide, "");
    AssertStrEq("a null side is none", snapshot.nextAotSide, "");
#endif
}

// With aot.smx loaded: a side setting changed by hand goes back at once.
void RenownTest_AotSideLock()
{
    ConVar vote = FindConVar("aot_team_vote");
    if (vote == null || !g_RenownAotSideHooked)
    {
        PrintToServer("%s aot side lock: aot.smx is not loaded, lock not checked", RENOWN_TEST_TAG);
        return;
    }
    vote.SetString("1");
    char value[16];
    vote.GetString(value, sizeof(value));
    AssertStrEq("aot_team_vote goes back to 0", value, "0");
}

// sm_renown_test_aotside: the side lock on a real AOT map with a stand-in
// merc (tools/plugin-test.ts --live aotside --map cp_badlands). The Defend
// mission is on RED; the merc joins RED, a hand change of aot_mode goes
// back, the merc asks for BLU and the side vote, leaves, rejoins and asks for
// BLU again; it stays on RED and the side stays Defend, with no reload. It
// prints "aotside live: PASS|FAIL <check>" and "aotside live: DONE failed=<n>".

#define RENOWN_AOT_SIDE_TEST_MERC "AOT Side Merc"

int g_RenownAotSideLiveFailed;

void NoteRenownAotSideLive(const char[] check, bool passed)
{
    PrintToServer("%s aotside live: %s %s", RENOWN_TEST_TAG, passed ? "PASS" : "FAIL", check);
    g_RenownAotSideLiveFailed += passed ? 0 : 1;
}

int FindRenownAotSideTestMerc()
{
    char name[MAX_NAME_LENGTH];
    for (int client = 1; client <= MaxClients; client++)
    {
        if (IsClientInGame(client) && GetClientName(client, name, sizeof(name)) && StrEqual(name, RENOWN_AOT_SIDE_TEST_MERC))
        {
            return client;
        }
    }
    return 0;
}

void PrintRenownAotSideLiveState(const char[] when)
{
    char mode[16], start[16], vote[8];
    ConVar cvar = FindConVar("aot_mode");
    if (cvar != null) cvar.GetString(mode, sizeof(mode));
    cvar = FindConVar("aot_team_start");
    if (cvar != null) cvar.GetString(start, sizeof(start));
    cvar = FindConVar("aot_team_vote");
    if (cvar != null) cvar.GetString(vote, sizeof(vote));
    int merc = FindRenownAotSideTestMerc();
    PrintToServer("%s aotside live: %s: map %s, side %s, aot_mode %s, aot_team_start %s, aot_team_vote %s, AOT mode %d, merc team %d",
        RENOWN_TEST_TAG, when, g_CurrentMap, g_RenownAotSide, mode, start, vote, IsRenownAotAvailable() ? view_as<int>(AOT_GetMode()) : -1, merc > 0 ? GetClientTeam(merc) : -1);
}

bool IsRenownAotSideLiveDefend()
{
    char mode[16];
    ConVar cvar = FindConVar("aot_mode");
    if (cvar != null) cvar.GetString(mode, sizeof(mode));
    return StrEqual(g_RenownAotSide, "defend") && StrEqual(mode, "defend") && IsRenownAotAvailable() && AOT_GetMode() == AOT_Mode_Defend;
}

void AddRenownAotSideTestMerc()
{
    ServerCommand("tf_bot_add 1 soldier red easy noquota \"%s\"", RENOWN_AOT_SIDE_TEST_MERC);
}

// The stand-in plays as a human for AOT (its aot_test_human), then asks for BLU.
void DriveRenownAotSideTestMerc(int merc)
{
    ServerCommand("aot_test_human #%d 1", GetClientUserId(merc));
    ServerExecute();
    FakeClientCommand(merc, "jointeam blue");
    FakeClientCommand(merc, "sm_side");
    FakeClientCommand(merc, "sm_blu");
}

public Action Command_RenownTestAotSide(int args)
{
    g_RenownAotSideLiveFailed = 0;
    PrintRenownAotSideLiveState("start");
    NoteRenownAotSideLive("the map runs AOT", IsRenownAotMap());
    NoteRenownAotSideLive("the mission plays Defend: aot_mode defend, AOT in defend", IsRenownAotSideLiveDefend());
    AddRenownAotSideTestMerc();
    CreateTimer(1.5, Timer_RenownAotSideLiveJoined, 0, TIMER_FLAG_NO_MAPCHANGE);
    return Plugin_Handled;
}

public Action Timer_RenownAotSideLiveJoined(Handle timer)
{
    int merc = FindRenownAotSideTestMerc();
    NoteRenownAotSideLive("a stand-in merc joined", merc > 0);
    NoteRenownAotSideLive("it plays RED", merc > 0 && GetClientTeam(merc) == view_as<int>(TFTeam_Red));
    if (merc > 0)
    {
        DriveRenownAotSideTestMerc(merc);
    }
    PrintToServer("%s aotside live: the console sets aot_mode team", RENOWN_TEST_TAG);
    ServerCommand("aot_mode team");
    ServerExecute();
    CreateTimer(1.0, Timer_RenownAotSideLiveLeave, 0, TIMER_FLAG_NO_MAPCHANGE);
    return Plugin_Stop;
}

public Action Timer_RenownAotSideLiveLeave(Handle timer)
{
    PrintRenownAotSideLiveState("after jointeam blue, sm_side, sm_blu and aot_mode team");
    int merc = FindRenownAotSideTestMerc();
    NoteRenownAotSideLive("aot_mode set by hand is defend again, AOT in defend", IsRenownAotSideLiveDefend());
    NoteRenownAotSideLive("the merc is still on RED", merc > 0 && GetClientTeam(merc) == view_as<int>(TFTeam_Red));
    NoteRenownAotSideLive("the side commands are off", IsRenownAotSideCommandBlocked("sm_side", g_RenownAotSide, IsRenownAotMap()) && IsRenownAotSideCommandBlocked("sm_blu", g_RenownAotSide, IsRenownAotMap()));
    if (merc > 0)
    {
        PrintToServer("%s aotside live: the merc leaves", RENOWN_TEST_TAG);
        KickClient(merc, "AOT side check: leaving");
    }
    CreateTimer(0.7, Timer_RenownAotSideLiveRejoin, 0, TIMER_FLAG_NO_MAPCHANGE);
    return Plugin_Stop;
}

public Action Timer_RenownAotSideLiveRejoin(Handle timer)
{
    NoteRenownAotSideLive("the merc is gone", FindRenownAotSideTestMerc() == 0);
    PrintToServer("%s aotside live: the merc rejoins", RENOWN_TEST_TAG);
    AddRenownAotSideTestMerc();
    CreateTimer(1.5, Timer_RenownAotSideLiveRejoined, 0, TIMER_FLAG_NO_MAPCHANGE);
    return Plugin_Stop;
}

public Action Timer_RenownAotSideLiveRejoined(Handle timer)
{
    int merc = FindRenownAotSideTestMerc();
    NoteRenownAotSideLive("the merc rejoined on RED", merc > 0 && GetClientTeam(merc) == view_as<int>(TFTeam_Red));
    if (merc > 0)
    {
        DriveRenownAotSideTestMerc(merc);
    }
    CreateTimer(0.8, Timer_RenownAotSideLiveDone, 0, TIMER_FLAG_NO_MAPCHANGE);
    return Plugin_Stop;
}

public Action Timer_RenownAotSideLiveDone(Handle timer)
{
    PrintRenownAotSideLiveState("after the rejoin and jointeam blue");
    int merc = FindRenownAotSideTestMerc();
    NoteRenownAotSideLive("after the rejoin the merc is still on RED", merc > 0 && GetClientTeam(merc) == view_as<int>(TFTeam_Red));
    // A reload would have ended this map's timers before here.
    NoteRenownAotSideLive("the side is still Defend, with no reload", IsRenownAotSideLiveDefend());
    if (merc > 0)
    {
        KickClient(merc, "AOT side check: done");
    }
    PrintToServer("%s aotside live: DONE failed=%d", RENOWN_TEST_TAG, g_RenownAotSideLiveFailed);
    return Plugin_Stop;
}
#endif
