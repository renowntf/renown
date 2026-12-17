#if defined _RENOWN_AOT_SIDE_TESTS_INCLUDED
    #endinput
#endif
#define _RENOWN_AOT_SIDE_TESTS_INCLUDED

// The side of an AOT mission (#177): unit tests (test build only, run from
// tests.inc). Included from tests.inc.

#if defined RENOWN_TESTS
#include <testing>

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
#endif
