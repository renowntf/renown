#if defined _RENOWN_EXP_TESTS_INCLUDED
    #endinput
#endif
#define _RENOWN_EXP_TESTS_INCLUDED

// Free-for-all Expeditions: unit tests (RENOWN_TESTS builds only). The
// pure rules, the TF2 settings, personal sessions and the spawn picker.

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

// Frees the slot at once. KickRenownExpTestMerc frees it in the next frame,
// and all suites run in one: later suites would still count the stand-in, and
// the server fills up.
void DropRenownExpTestMerc(int merc)
{
    if (merc > 0 && IsClientInGame(merc))
    {
        ClearRenownSession(merc);
        KickClientEx(merc, "Renown test");
    }
}

bool RenownExpNear(float value, float expected)
{
    return FloatAbs(value - expected) < 0.001;
}

public void RenownTest_ExpeditionRules()
{
    AssertEq("merc cap: 64 slots hold 10 mercs and TF2's 22 robots", RenownExpeditionMercCap(10, 22, 64), 10);
    AssertEq("merc cap: 32 slots keep TF2's 22 robots and 2 spare: 8", RenownExpeditionMercCap(10, 22, 32), 8);
    AssertEq("merc cap: never under 1", RenownExpeditionMercCap(10, 22, 16), 1);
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
    AssertTrue("random spawns: a Fort's robots keep the mission's spawns", !RenownRandomSpawnsOn(true, RenownObjective_Fort, defaults));
    AssertTrue("random spawns: a Fort when listed", RenownRandomSpawnsOn(true, RenownObjective_Fort, "expeditions fort"));
    AssertTrue("random spawns: never in a Mission", !RenownRandomSpawnsOn(false, RenownObjective_None, defaults));
    AssertTrue("random spawns: Raid off when not listed", !RenownRandomSpawnsOn(true, RenownObjective_Raid, "expeditions, escort"));
    AssertTrue("random spawns: commas and any case", RenownRandomSpawnsOn(true, RenownObjective_Escort, "expeditions,ESCORT"));
    AssertTrue("random spawns: an empty list moves none", !RenownRandomSpawnsOn(true, RenownObjective_None, ""));
    char runId[64];
    FormatRenownSessionRunId(runId, sizeof(runId), "mvm_bigrock", 1764547200);
    AssertStrEq("session run id: map and start", runId, "mvm_bigrock-s1764547200");
}

// The TF2 settings an Expedition changes, and the one it leaves alone (#147):
// TF2's own robot limit stays, with mercs on the server or not.
public void RenownTest_ExpeditionSettings()
{
    RenownMode savedMode = g_Mode;
    int savedWave = g_Wave;
    int savedDepth = g_GauntletDepth;
    char savedObjective[16];
    GetConVarString(g_CvarObjective, savedObjective, sizeof(savedObjective));
    ConVar cash = FindConVar("tf_mvm_endless_bot_cash");
    ConVar boost = FindConVar("tf_mvm_endless_tank_boost");
    ConVar wait = FindConVar("tf_mvm_endless_wait_time");
    ConVar invaders = FindConVar("tf_mvm_max_invaders");
    bool found = cash != null && boost != null && wait != null && invaders != null;
    AssertTrue("TF2 has the endless settings", found);
    if (!found)
    {
        return;
    }
    RestoreRenownExpeditionCvars();
    float tf2Cash = cash.FloatValue, tf2Boost = boost.FloatValue, tf2Wait = wait.FloatValue;
    int tf2Robots = invaders.IntValue;
    g_Wave = 40;
    g_GauntletDepth = 6;
    g_Mode = Mode_Expedition;

    SetConVarString(g_CvarObjective, "raid");
    int first = CreateRenownExpTestMerc("T1");
    int second = CreateRenownExpTestMerc("T2");
    int mercs = CountRenownExpeditionMercs();
    ApplyRenownExpeditionLimits();
    OnRenownExpeditionWaveCleared();
    float raidCash = cash.FloatValue, raidBoost = boost.FloatValue;
    int raidWave = GetRenownDifficultyWave();

    SetConVarString(g_CvarObjective, "none");
    OnRenownExpeditionWaveCleared();
    float endlessCash = cash.FloatValue, endlessWait = wait.FloatValue;
    int endlessWave = GetRenownDifficultyWave();

    SetConVarString(g_CvarObjective, "gauntlet");
    OnRenownExpeditionWaveCleared();
    float gauntletCash = cash.FloatValue, gauntletBoost = boost.FloatValue, gauntletWait = wait.FloatValue;
    int gauntletWave = GetRenownDifficultyWave();
    int robots = invaders.IntValue;

    SetConVarString(g_CvarObjective, "none");
    OnRenownExpeditionWaveCleared();
    g_Mode = Mode_Rift;
    RestoreRenownExpeditionCvars();
    float backCash = cash.FloatValue, backWait = wait.FloatValue;
    int missionWave = GetRenownDifficultyWave();

    // The plugin unloads after an Expedition's batch: the next build finds
    // TF2's values, not the Expedition's.
    g_Mode = Mode_Expedition;
    OnRenownExpeditionWaveCleared();
    ApplyRenownAotVotes(true);
    RenownPlaylistPluginEnd();
    int unloadVotes = g_RenownAotVoteSaved[0];
    float unloadCash = cash.FloatValue, unloadBoost = boost.FloatValue, unloadWait = wait.FloatValue;

    KickRenownExpTestMerc(second);
    KickRenownExpTestMerc(first);
    OpenRenownTestRed();
    SetConVarString(g_CvarObjective, savedObjective);
    g_GauntletDepth = savedDepth;
    g_Wave = savedWave;
    g_Mode = savedMode;
    // The unload put these back as well; the plugin is still here.
    ApplyRenownPlaylistMapCycle();
    ApplyRenownExpeditionPublic();
    ApplyRenownAotVotes(IsRenownAotServerType());

    AssertEq("two stand-in mercs on RED", mercs, 2);
    AssertEq("TF2's own robot limit is left alone", robots, tf2Robots);
    AssertTrue("a Raid's robots climb like endless survival", RenownExpNear(raidCash, RENOWN_ONE_WAVE_BOT_CASH));
    AssertTrue("a Raid's Tank gets no endless health", RenownExpNear(raidBoost, 0.0));
    AssertEq("a Raid rolls charged robots as wave 1", raidWave, 1);
    AssertTrue("endless survival: a slow climb", RenownExpNear(endlessCash, RENOWN_ONE_WAVE_BOT_CASH));
    AssertTrue("endless survival: the next batch a second later", RenownExpNear(endlessWait, RENOWN_ONE_WAVE_BATCH_GAP));
    AssertEq("endless survival rolls charged robots as wave 1", endlessWave, 1);
    AssertTrue("a Gauntlet keeps TF2's own endless cash", RenownExpNear(gauntletCash, tf2Cash));
    AssertTrue("a Gauntlet keeps TF2's own Tank boost", RenownExpNear(gauntletBoost, tf2Boost));
    AssertTrue("a Gauntlet keeps TF2's own gap between waves", RenownExpNear(gauntletWait, tf2Wait));
    AssertEq("a Gauntlet rolls charged robots by its wave", gauntletWave, 7);
    AssertTrue("another mode gets TF2's endless cash back", RenownExpNear(backCash, tf2Cash));
    AssertTrue("another mode gets TF2's gap back", RenownExpNear(backWait, tf2Wait));
    AssertEq("a Mission reads the server's wave", missionWave, 40);
    AssertTrue("an unload gives TF2's endless cash back", RenownExpNear(unloadCash, tf2Cash));
    AssertTrue("an unload gives TF2's Tank boost back", RenownExpNear(unloadBoost, tf2Boost));
    AssertTrue("an unload gives TF2's gap back", RenownExpNear(unloadWait, tf2Wait));
    AssertEq("an unload gives the server's map votes back", unloadVotes, -1);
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

#include "renown/exp_tests_sessions.inc"
#include "renown/exp_tests_spawns.inc"
#include "renown/merc_spawns_tests.inc"
#include "renown/exp_tests_dropin.inc"
#include "renown/exp_doors_tests.inc"
#endif
