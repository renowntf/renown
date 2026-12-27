#if defined _RENOWN_EXP_TANKS_TESTS_INCLUDED
    #endinput
#endif
#define _RENOWN_EXP_TANKS_TESTS_INCLUDED

// Tanks in a running game (RENOWN_TESTS builds only). Included from
// renown.sp's test block.
//
// sm_renown_test_tanks checks the rule (only a plain Expedition drops its
// Tanks), then creates a Tank as an Expedition with no objective and checks
// it is gone half a second later, and creates one in Missions and checks it
// stays (the test then removes it). The mode and objective are put back
// after. It prints "tanks live: PASS|FAIL <check>" lines and "tanks live:
// DONE failed=<n>" (tools/plugin-test.ts --live tanks).

#if defined RENOWN_TESTS

#define RENOWN_EXP_TANK_LIVE_WAIT 0.5

int g_RenownTankLiveFailed;
int g_RenownTankLiveExpedition;
int g_RenownTankLiveMissions;
RenownMode g_RenownTankLiveMode;
char g_RenownTankLiveObjective[16];
// The Full Roster's Tank is kept: put aside for the check.
bool g_RenownTankLiveRoster;

void InitRenownExpeditionTankTests()
{
    RegServerCmd("sm_renown_test_tanks", Command_RenownTestTanks, "Test build: check that Expeditions remove Tanks and Missions keep them");
}

void NoteRenownTankLive(const char[] check, bool passed)
{
    PrintToServer("%s tanks live: %s %s", RENOWN_TEST_TAG, passed ? "PASS" : "FAIL", check);
    if (!passed)
    {
        g_RenownTankLiveFailed++;
    }
}

int CreateRenownTankLiveTank()
{
    int tank = CreateEntityByName("tank_boss");
    return tank > MaxClients ? EntIndexToEntRef(tank) : INVALID_ENT_REFERENCE;
}

bool IsRenownTankLiveThere(int ref)
{
    return ref != INVALID_ENT_REFERENCE && EntRefToEntIndex(ref) != INVALID_ENT_REFERENCE;
}

public Action Command_RenownTestTanks(int args)
{
    g_RenownTankLiveFailed = 0;
    NoteRenownTankLive("a plain Expedition has no Tanks", IsRenownTankFreeRun(true, RenownObjective_None, false));
    NoteRenownTankLive("a Gauntlet keeps its Tanks", !IsRenownTankFreeRun(true, RenownObjective_Gauntlet, false));
    NoteRenownTankLive("a Raid has no Tanks", IsRenownTankFreeRun(true, RenownObjective_Raid, false));
    NoteRenownTankLive("an Escort has no Tanks", IsRenownTankFreeRun(true, RenownObjective_Escort, false));
    NoteRenownTankLive("Missions keep their Tanks", !IsRenownTankFreeRun(false, RenownObjective_None, false));
    NoteRenownTankLive("renown_expedition_tanks 1 keeps them", !IsRenownTankFreeRun(true, RenownObjective_None, true));
    NoteRenownTankLive("the stock Tank icon is a Tank", IsRenownTankIcon("tank"));
    NoteRenownTankLive("a custom Tank icon is a Tank", IsRenownTankIcon("tank_sticky_hellmet"));
    NoteRenownTankLive("a robot icon is not a Tank", !IsRenownTankIcon("heavy_giant"));
    // #135: TF2 ends a rolled wave that only had a removed Tank before
    // Renown starts it; that clear is not counted.
    NoteRenownTankLive("an Expedition clear before its wave started is skipped", IsRenownUnplayedWaveClear(true, 12.5));
    NoteRenownTankLive("an Expedition clear of a started wave counts", !IsRenownUnplayedWaveClear(true, 0.0));
    NoteRenownTankLive("Missions count every clear", !IsRenownUnplayedWaveClear(false, 12.5));

    g_RenownTankLiveMode = g_Mode;
    g_RenownTankLiveRoster = g_RenownRosterTank;
    g_RenownRosterTank = false;
    g_CvarObjective.GetString(g_RenownTankLiveObjective, sizeof(g_RenownTankLiveObjective));
    g_CvarObjective.SetString("none");
    g_Mode = Mode_Expedition;
    NoteRenownTankLive("the test Expedition is tank-free", IsRenownExpeditionTankFree());
    g_RenownTankLiveExpedition = CreateRenownTankLiveTank();
    NoteRenownTankLive("a Tank can be created", IsRenownTankLiveThere(g_RenownTankLiveExpedition));
    CreateTimer(RENOWN_EXP_TANK_LIVE_WAIT, Timer_RenownTankLiveExpedition, _, TIMER_FLAG_NO_MAPCHANGE);
    return Plugin_Handled;
}

public Action Timer_RenownTankLiveExpedition(Handle timer)
{
    bool gone = !IsRenownTankLiveThere(g_RenownTankLiveExpedition);
    NoteRenownTankLive("an Expedition removes a new Tank", gone);
    if (!gone)
    {
        RemoveEntity(EntRefToEntIndex(g_RenownTankLiveExpedition));
    }
    g_Mode = Mode_Rift;
    g_RenownTankLiveMissions = CreateRenownTankLiveTank();
    CreateTimer(RENOWN_EXP_TANK_LIVE_WAIT, Timer_RenownTankLiveMissions, _, TIMER_FLAG_NO_MAPCHANGE);
    return Plugin_Stop;
}

public Action Timer_RenownTankLiveMissions(Handle timer)
{
    bool kept = IsRenownTankLiveThere(g_RenownTankLiveMissions);
    NoteRenownTankLive("Missions keep a new Tank", kept);
    if (kept)
    {
        RemoveEntity(EntRefToEntIndex(g_RenownTankLiveMissions));
    }
    g_Mode = g_RenownTankLiveMode;
    g_RenownRosterTank = g_RenownTankLiveRoster;
    g_CvarObjective.SetString(g_RenownTankLiveObjective);
    PrintToServer("%s tanks live: DONE failed=%d", RENOWN_TEST_TAG, g_RenownTankLiveFailed);
    return Plugin_Stop;
}

#endif
