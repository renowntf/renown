#if defined _RENOWN_GAUNTLET_MISSION_LIVE_TESTS_INCLUDED
    #endinput
#endif
#define _RENOWN_GAUNTLET_MISSION_LIVE_TESTS_INCLUDED

// sm_renown_test_gauntlet (test build): a generated Gauntlet mission in game
// (gauntlet_mission.inc, renowntf/renown#13). The runner writes one the way
// the API answers it (tools/plugin-test-fixtures-gauntlet.ts). The check
// hands that file to the plugin as the answer to its call, waits until TF2
// has read it, then goes back to the stock mission. It prints "gauntlet
// live: PASS|FAIL <check>" lines and "gauntlet live: DONE failed=<n>"
// (tools/plugin-test.ts --live gauntlet). Then it plays Phoenix and a stuck
// wave (gauntlet_play_live_tests.inc).

#define RENOWN_GAUNTLET_LIVE_FILE "data/renown_gauntlet_test.pop"
#define RENOWN_GAUNTLET_LIVE_MERC "Renown Test Merc Gauntlet"
#define RENOWN_GAUNTLET_LIVE_WAVES 30
// Seconds each mission may take to load.
#define RENOWN_GAUNTLET_LIVE_WAIT 30

enum RenownGauntletLiveStep
{
    // TF2 has the stock mission, then the generated one, then its waves
    // counted without endless MvM, then the stock one.
    GauntletLive_Stock = 0,
    GauntletLive_Generated,
    GauntletLive_Waves,
    GauntletLive_Back
}

RenownGauntletLiveStep g_GauntletLiveStep;
int g_GauntletLiveWaited;
int g_GauntletLiveFailed;
int g_GauntletLiveMerc;
char g_GauntletLiveStock[RENOWN_MAX_RUN_MISSION];

void InitRenownGauntletMissionLiveTests()
{
    RegServerCmd("sm_renown_test_gauntlet", Command_RenownTestGauntlet, "Test build: load a generated Gauntlet mission and go back to the stock one");
}

void NoteRenownGauntletLive(const char[] check, bool passed)
{
    PrintToServer("%s gauntlet live: %s %s", RENOWN_TEST_TAG, passed ? "PASS" : "FAIL", check);
    g_GauntletLiveFailed += passed ? 0 : 1;
}

public Action Command_RenownTestGauntlet(int args)
{
    g_GauntletLiveStep = GauntletLive_Stock;
    g_GauntletLiveWaited = 0;
    g_GauntletLiveFailed = 0;
    g_GauntletLiveMerc = 0;
    g_GauntletLiveStock[0] = '\0';
    // TF2 starts no round, and so reads no mission, while nobody plays.
    int merc = CreateFakeClient(RENOWN_GAUNTLET_LIVE_MERC);
    if (merc > 0)
    {
        ChangeClientTeam(merc, RenownMercTeam());
        TF2_SetPlayerClass(merc, TFClass_Soldier, false, true);
        TF2_RespawnPlayer(merc);
        g_GauntletLiveMerc = GetClientUserId(merc);
    }
    g_Mode = Mode_Expedition;
    g_CvarObjective.SetString("gauntlet");
    NoteRenownGauntletLive("the server runs a Gauntlet", IsRenownGauntletRun());
    CreateTimer(1.0, Timer_RenownGauntletLive, 0, TIMER_REPEAT | TIMER_FLAG_NO_MAPCHANGE);
    return Plugin_Handled;
}

public Action Timer_RenownGauntletLive(Handle timer)
{
    g_GauntletLiveWaited++;
    bool late = g_GauntletLiveWaited >= RENOWN_GAUNTLET_LIVE_WAIT;
    char loaded[RENOWN_MAX_RUN_MISSION], seed[RENOWN_GAUNTLET_SEED_LENGTH + 1];
    bool generated = ReadRenownLoadedGauntletMission(loaded, sizeof(loaded), seed, sizeof(seed));
    int waves = ReadRenownMvmTotalWaves();
    ConVar endless = FindConVar("tf_mvm_endless_force_on");
    // Endless MvM shows no wave total.
    bool looped = endless != null && endless.BoolValue;
    switch (g_GauntletLiveStep)
    {
        case GauntletLive_Stock:
        {
            if (waves < 1 && !looped && !late)
            {
                return Plugin_Continue;
            }
            ResolveRenownMission(g_GauntletLiveStock, sizeof(g_GauntletLiveStock));
            PrintToServer("%s gauntlet live: the stock mission %s has %d waves (endless %d)", RENOWN_TEST_TAG, g_GauntletLiveStock, waves, looped ? 1 : 0);
            NoteRenownGauntletLive("TF2 read the stock mission", (waves > 0 || looped) && !generated);
            if (!HandRenownGauntletLiveMission())
            {
                return EndRenownGauntletLive();
            }
            StepRenownGauntletLive(GauntletLive_Generated);
        }
        case GauntletLive_Generated:
        {
            bool read = generated && g_GauntletMissionStage == GauntletMission_Settled;
            if (!read && !late)
            {
                return Plugin_Continue;
            }
            PrintToServer("%s gauntlet live: %s has %d waves, %d robots in the first, after %d s (endless %d, stage %d)", RENOWN_TEST_TAG, loaded, waves, ReadRenownWaveEnemyCount(), g_GauntletLiveWaited, looped ? 1 : 0, view_as<int>(g_GauntletMissionStage));
            NoteRenownGauntletLive("TF2 loaded the generated mission", generated && StrEqual(seed, g_GauntletMissionSeed));
            NoteRenownGauntletLive("its first wave has robots", ReadRenownWaveEnemyCount() > 0);
            char mission[RENOWN_MAX_RUN_MISSION], text[16];
            ResolveRenownMission(mission, sizeof(mission));
            NoteRenownGauntletLive("the run keeps the stock mission's name", StrEqual(mission, g_GauntletLiveStock, false));
            NoteRenownGauntletLive("the HUD has its seed", GetRenownGauntletNextSeed(text, sizeof(text)));
            // The same file again without endless MvM: TF2 tells its waves.
            if (endless != null)
            {
                endless.BoolValue = false;
            }
            ServerCommand("tf_mvm_popfile %s", loaded);
            StepRenownGauntletLive(GauntletLive_Waves);
        }
        case GauntletLive_Waves:
        {
            if ((!generated || waves != RENOWN_GAUNTLET_LIVE_WAVES) && !late)
            {
                return Plugin_Continue;
            }
            PrintToServer("%s gauntlet live: %s has %d waves without endless MvM, after %d s", RENOWN_TEST_TAG, loaded, waves, g_GauntletLiveWaited);
            NoteRenownGauntletLive("TF2 read every wave of it", generated && waves == RENOWN_GAUNTLET_LIVE_WAVES);
            KeepRenownGauntletStockMission("the check asks for it");
            StepRenownGauntletLive(GauntletLive_Back);
        }
        case GauntletLive_Back:
        {
            if ((generated || (waves < 1 && !looped)) && !late)
            {
                return Plugin_Continue;
            }
            NoteRenownGauntletLive("the stock mission is back", !generated && StrEqual(loaded, g_GauntletLiveStock, false));
            StartRenownGauntletPlayLive();
            return Plugin_Stop;
        }
    }
    return Plugin_Continue;
}

void StepRenownGauntletLive(RenownGauntletLiveStep step)
{
    g_GauntletLiveStep = step;
    g_GauntletLiveWaited = 0;
}

// The runner's file, as if the API had just answered with it.
bool HandRenownGauntletLiveMission()
{
    char from[PLATFORM_MAX_PATH], temp[PLATFORM_MAX_PATH];
    BuildPath(Path_SM, from, sizeof(from), RENOWN_GAUNTLET_LIVE_FILE);
    g_GauntletMissionSerial++;
    FormatRenownGauntletMissionTemp(g_GauntletMissionSerial, temp, sizeof(temp));
    if (!DirExists("scripts/population"))
    {
        CreateDirectory("scripts/population", 493);
    }
    bool copied = CopyRenownGauntletLiveFile(from, temp);
    NoteRenownGauntletLive("the runner wrote a mission", copied);
    if (!copied)
    {
        return false;
    }
    g_GauntletMissionStage = GauntletMission_Asked;
    TakeRenownGauntletMission(temp, 200, "");
    bool taken = g_GauntletMissionStage == GauntletMission_Loading;
    NoteRenownGauntletLive("the plugin took it", taken);
    return taken;
}

bool CopyRenownGauntletLiveFile(const char[] from, const char[] to)
{
    File source = OpenFile(from, "r");
    if (source == null)
    {
        return false;
    }
    File target = OpenFile(to, "w");
    if (target == null)
    {
        delete source;
        return false;
    }
    char line[1024];
    while (!source.EndOfFile() && source.ReadLine(line, sizeof(line)))
    {
        target.WriteString(line, false);
    }
    delete source;
    delete target;
    return true;
}

Action EndRenownGauntletLive()
{
    int merc = GetClientOfUserId(g_GauntletLiveMerc);
    if (merc > 0)
    {
        KickClient(merc, "Renown test");
    }
    PrintToServer("%s gauntlet live: DONE failed=%d", RENOWN_TEST_TAG, g_GauntletLiveFailed);
    if (FindCommandLineParam("-renown_test_quit"))
    {
        CreateTimer(1.0, Timer_RenownTestQuit, 0);
    }
    return Plugin_Stop;
}
