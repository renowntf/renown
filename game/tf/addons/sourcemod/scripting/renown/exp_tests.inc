#if defined _RENOWN_EXP_TESTS_INCLUDED
    #endinput
#endif
#define _RENOWN_EXP_TESTS_INCLUDED

// Free-for-all Expeditions: unit tests (RENOWN_TESTS builds only). The
// threat rules, threat on a server, personal sessions and the spawn picker.

#if defined RENOWN_TESTS
// A merc stand-in on RED, alive: named like the self-test merc, so the
// plugin counts it as a player (tests.inc IsRenownTestMerc).
// The test server runs many stand-in mercs at once. A team of 6 (or the
// Big Squad 10) would leave a new one off RED, so the test build opens RED to
// every slot first.
void OpenRenownTestRed()
{
    if (g_CvarMvmDefenders != null && g_CvarMvmDefenders.IntValue < MaxClients)
    {
        SetConVarInt(g_CvarMvmDefenders, MaxClients);
    }
    if (g_CvarMvmMaxConnectedPlayers != null && g_CvarMvmMaxConnectedPlayers.IntValue < MaxClients)
    {
        SetConVarInt(g_CvarMvmMaxConnectedPlayers, MaxClients);
    }
}

int CreateRenownExpTestMerc(const char[] suffix)
{
    OpenRenownTestRed();
    char name[MAX_NAME_LENGTH];
    FormatEx(name, sizeof(name), "%s %s", RENOWN_TEST_MERC_NAME, suffix);
    int merc = CreateFakeClient(name);
    if (merc <= 0)
    {
        return 0;
    }
    ChangeClientTeam(merc, view_as<int>(TFTeam_Red));
    TF2_SetPlayerClass(merc, TFClass_Soldier);
    TF2_RespawnPlayer(merc);
    g_StateLoaded[merc] = true;
    return merc;
}

void KickRenownExpTestMerc(int merc)
{
    if (merc > 0 && IsClientInGame(merc))
    {
        ClearRenownSession(merc);
        KickClient(merc, "Renown test");
    }
}

bool RenownExpNear(float value, float expected)
{
    return FloatAbs(value - expected) < 0.001;
}

public void RenownTest_ExpeditionRules()
{
    AssertEq("ceiling, no mercs: the base", RenownThreatCeiling(0, 6, 2), 6);
    AssertEq("ceiling, 1 merc: 8", RenownThreatCeiling(1, 6, 2), 8);
    AssertEq("ceiling, 30 mercs: 66", RenownThreatCeiling(30, 6, 2), 66);
    AssertEq("ceiling is never under 1", RenownThreatCeiling(0, 0, 0), 1);
    AssertEq("a clear raises threat by 1", RenownThreatAfterClear(4, 8), 5);
    AssertEq("a clear never passes the ceiling", RenownThreatAfterClear(8, 8), 8);
    AssertEq("over the ceiling after mercs left: a clear brings it to the ceiling", RenownThreatAfterClear(20, 8), 8);
    AssertEq("wave start: over the ceiling falls to it", RenownThreatAtWaveStart(20, 12), 12);
    AssertEq("wave start: under the ceiling stays", RenownThreatAtWaveStart(5, 12), 5);
    AssertEq("robots at once: no mercs, the base", RenownRobotsAtOnce(0, 1, 8, 1, 24, 4, 100, 30), 8);
    AssertEq("robots at once: 10 mercs, 8 + 10", RenownRobotsAtOnce(10, 1, 8, 1, 24, 4, 100, 30), 18);
    AssertEq("robots at once: 30 mercs, the cap", RenownRobotsAtOnce(30, 1, 8, 1, 24, 4, 100, 30), 24);
    AssertEq("robots at once: threat 9 adds 2", RenownRobotsAtOnce(4, 9, 8, 1, 24, 4, 100, 30), 14);
    AssertEq("robots at once: threat bonus off", RenownRobotsAtOnce(4, 9, 8, 1, 24, 0, 100, 30), 12);
    AssertEq("robots at once: solo merc, 5 + 3", RenownRobotsAtOnce(1, 1, 5, 3, 24, 4, 64, 10), 8);
    AssertEq("robots at once: 3 mercs, 5 + 9", RenownRobotsAtOnce(3, 1, 5, 3, 24, 4, 64, 10), 14);
    AssertEq("robots at once: 6 mercs, 5 + 18", RenownRobotsAtOnce(6, 1, 5, 3, 24, 4, 64, 10), 23);
    AssertEq("robots at once: 7 mercs, the cap 24", RenownRobotsAtOnce(7, 1, 5, 3, 24, 4, 64, 10), 24);
    AssertEq("robots at once: per merc 0, the base only", RenownRobotsAtOnce(6, 1, 5, 0, 24, 4, 64, 10), 5);
    AssertEq("merc cap: 32 slots keep the robot base and 2 spare: 22", RenownExpeditionMercCap(30, 8, 32), 22);
    AssertEq("merc cap: 64 slots take all 30", RenownExpeditionMercCap(30, 8, 64), 30);
    AssertEq("merc cap: never under 1", RenownExpeditionMercCap(30, 8, 8), 1);
    AssertEq("robots at once: 32 slots, 22 merc slots, 2 spare: the base 8", RenownRobotsAtOnce(5, 1, 8, 1, 24, 4, 32, 30), 8);
    AssertEq("robots at once: 64 slots keep 30 + 2 free: 24 fits", RenownRobotsAtOnce(30, 1, 8, 1, 24, 4, 64, 30), 24);
    AssertEq("robots at once: 50 slots: 18 at most", RenownRobotsAtOnce(30, 1, 8, 1, 24, 4, 50, 30), 18);
    AssertTrue("Big Squad health: 6 mercs, stock", RenownExpNear(RenownSquadHealthFactor(6), 1.0));
    AssertTrue("Big Squad health: 10 mercs, +48%", RenownExpNear(RenownSquadHealthFactor(10), 1.48));
    AssertTrue("threat health: threat 1, stock", RenownExpNear(RenownThreatHealthFactor(1, 0.05), 1.0));
    AssertTrue("threat health: threat 11, +50%", RenownExpNear(RenownThreatHealthFactor(11, 0.05), 1.5));
    AssertEq("giants: under the start, none", RenownThreatGiantPerMille(4, 5, 10, 150), 0);
    AssertEq("giants: at the start, one step", RenownThreatGiantPerMille(5, 5, 10, 150), 10);
    AssertEq("giants: capped", RenownThreatGiantPerMille(60, 5, 10, 150), 150);
    AssertTrue("TF2 endless cash: threat 1 buys nothing", RenownExpNear(RenownEndlessPerWave(1, 40, 120.0), 0.0));
    AssertTrue("TF2 endless cash: threat 5 at TF2 wave 10 = 4 waves' worth", RenownExpNear(RenownEndlessPerWave(5, 10, 120.0) * 10.0, 480.0));
    AssertTrue("TF2 endless cash: wave index 0 counts as 1", RenownExpNear(RenownEndlessPerWave(3, 0, 120.0), 240.0));
    AssertEq("stars: 4 waves, none", RenownExpeditionStars(4), 0);
    AssertEq("stars: 5 waves, 1", RenownExpeditionStars(5), 1);
    AssertEq("stars: 15 waves, 2", RenownExpeditionStars(15), 2);
    AssertEq("stars: 200 waves, 5", RenownExpeditionStars(200), 5);
    char defaults[128];
    g_CvarRandomSpawns.GetDefault(defaults, sizeof(defaults));
    AssertTrue("random spawns: a plain Expedition", RenownRandomSpawnsOn(true, RenownObjective_None, defaults));
    AssertTrue("random spawns: Raid", RenownRandomSpawnsOn(true, RenownObjective_Raid, defaults));
    AssertTrue("random spawns: Escort", RenownRandomSpawnsOn(true, RenownObjective_Escort, defaults));
    AssertTrue("random spawns: Gauntlet", RenownRandomSpawnsOn(true, RenownObjective_Gauntlet, defaults));
    AssertTrue("random spawns: never in a Mission", !RenownRandomSpawnsOn(false, RenownObjective_None, defaults));
    AssertTrue("random spawns: never in an Invasion", !RenownRandomSpawnsOn(true, RenownObjective_Invasion, defaults));
    AssertTrue("random spawns: Raid off when not listed", !RenownRandomSpawnsOn(true, RenownObjective_Raid, "expeditions, escort"));
    AssertTrue("random spawns: commas and any case", RenownRandomSpawnsOn(true, RenownObjective_Escort, "expeditions,ESCORT"));
    AssertTrue("random spawns: an empty list moves none", !RenownRandomSpawnsOn(true, RenownObjective_None, ""));
    char runId[64];
    FormatRenownSessionRunId(runId, sizeof(runId), "mvm_bigrock", 1764547200);
    AssertStrEq("session run id: map and start", runId, "mvm_bigrock-s1764547200");
}

// Threat on a live server (a Raid: endless survival has none): the ceiling
// follows the mercs present, it falls at the next wave when mercs leave, and
// an empty server is back at 1.
public void RenownTest_ExpeditionThreat()
{
    RenownMode savedMode = g_Mode;
    int savedThreat = g_RenownThreat;
    char savedObjective[16];
    GetConVarString(g_CvarObjective, savedObjective, sizeof(savedObjective));
    g_Mode = Mode_Expedition;
    SetConVarString(g_CvarObjective, "raid");
    // No mercs on the server yet: threat goes back to 1.
    g_RenownThreat = 7;
    OnRenownThreatMercsChanged();
    int emptyThreat = g_RenownThreat;
    int first = CreateRenownExpTestMerc("T1");
    int second = CreateRenownExpTestMerc("T2");
    int mercs = CountRenownExpeditionMercs();
    int ceilingTwo = GetRenownThreatCeilingNow();
    g_RenownThreat = 3;
    OnRenownThreatWaveCleared(40);
    int afterClear = g_RenownThreat;
    ConVar cash = FindConVar("tf_mvm_endless_bot_cash");
    float cashSet = cash != null ? cash.FloatValue : -1.0;
    g_RenownThreat = 30;
    OnRenownThreatWaveStarted();
    int fellToCeiling = g_RenownThreat;
    ConVar invaders = FindConVar("tf_mvm_max_invaders");
    int invadersSet = invaders != null ? invaders.IntValue : -1;
    // Endless survival: threat stays at 1, the next batch comes a second later.
    SetConVarString(g_CvarObjective, "none");
    g_RenownThreat = 3;
    OnRenownThreatWaveCleared(40);
    int endlessThreat = g_RenownThreat;
    ConVar wait = FindConVar("tf_mvm_endless_wait_time");
    float waitSet = wait != null ? wait.FloatValue : -1.0;
    OnRenownThreatWaveStarted();
    int endlessStart = g_RenownThreat;
    SetConVarString(g_CvarObjective, "raid");
    KickRenownExpTestMerc(second);
    int ceilingOne = RenownThreatCeiling(1, g_CvarExpThreatBase.IntValue, g_CvarExpThreatPerMerc.IntValue);
    KickRenownExpTestMerc(first);
    RestoreRenownThreatCvars();
    float waitBack = wait != null ? wait.FloatValue : -1.0;
    SetConVarString(g_CvarObjective, savedObjective);
    g_Mode = savedMode;
    g_RenownThreat = savedThreat;

    AssertEq("two stand-in mercs on RED", mercs, 2);
    AssertEq("ceiling with 2 mercs: 6 + 2 x 2", ceilingTwo, 10);
    AssertEq("a cleared wave raises threat", afterClear, 4);
    AssertTrue("TF2's endless bot cash follows threat 4 at wave 40", RenownExpNear(cashSet, 120.0 * 3.0 / 40.0));
    AssertEq("wave start over the ceiling: falls to 10", fellToCeiling, 10);
    AssertEq("robots at once set on TF2: 5 + 3 x 2 mercs + (10 - 1) / 4", invadersSet, ComputeRenownRobotsAtOnceFor(2, 10));
    AssertEq("ceiling with 1 merc: 8", ceilingOne, 8);
    AssertEq("an empty server is back at threat 1", emptyThreat, 1);
    AssertEq("endless survival: a cleared batch keeps threat at 1", endlessThreat, 1);
    AssertEq("endless survival: a new batch keeps threat at 1", endlessStart, 1);
    AssertTrue("endless survival: the next batch a second later", RenownExpNear(waitSet, 1.0));
    AssertTrue("TF2's gap between batches comes back", RenownExpNear(waitBack, 5.0));
}

// Turning sv_cheats off resets TF2's endless switch; an Expedition turns it
// back on, a Mission leaves it off.
public void RenownTest_ExpeditionEndlessStaysOn()
{
    if (g_CvarMvmEndless == null)
    {
        AssertTrue("TF2 has the endless MvM setting", false);
        return;
    }
    RenownMode savedMode = g_Mode;
    int savedEndless = g_CvarMvmEndless.IntValue;
    bool mvm = IsRenownMvmRuntime();

    g_Mode = Mode_Expedition;
    SetConVarInt(g_CvarMvmEndless, 0);
    bool switchedBack = KeepRenownEndlessWaves();
    int expedition = g_CvarMvmEndless.IntValue;
    bool again = KeepRenownEndlessWaves();

    g_Mode = Mode_Rift;
    SetConVarInt(g_CvarMvmEndless, 0);
    bool missionSwitched = KeepRenownEndlessWaves();
    int mission = g_CvarMvmEndless.IntValue;

    SetConVarInt(g_CvarMvmEndless, savedEndless);
    g_Mode = savedMode;

    AssertTrue("Expedition: endless switched back on", switchedBack == mvm);
    AssertEq("Expedition: endless is on", expedition, mvm ? 1 : 0);
    AssertTrue("Expedition: already on, nothing to do", !again);
    AssertTrue("Missions: endless left off", !missionSwitched);
    AssertEq("Missions: the mission keeps its last wave", mission, 0);
}

int ComputeRenownRobotsAtOnceFor(int mercs, int threat)
{
    return RenownRobotsAtOnce(mercs, threat, g_CvarExpRobotBase.IntValue, g_CvarExpRobotsPerMerc.IntValue, g_CvarExpRobotCap.IntValue, g_CvarExpThreatRobotEvery.IntValue, MaxClients, g_CvarExpMaxMercs.IntValue);
}

#include "renown/exp_tests_sessions.inc"
#include "renown/exp_tests_spawns.inc"
#include "renown/exp_tests_dropin.inc"
#endif
