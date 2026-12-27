#if defined _RENOWN_INVASION_WAVE_TIME_TESTS_INCLUDED
    #endinput
#endif
#define _RENOWN_INVASION_WAVE_TIME_TESTS_INCLUDED

// The time of an Invasion wave (#9): unit test (test build only, run from
// RenownTest_AotSide). Included from aot_side_tests.inc.

void RenownTest_InvasionWaveTime()
{
    char line[64];
    FormatRenownInvasionWaveLine(true, 3, "3:12.480", line, sizeof(line));
    AssertStrEq("a won wave says its time", line, "Wave 3 cleared in 3:12.480");
    FormatRenownInvasionWaveLine(false, 3, "3:12.480", line, sizeof(line));
    AssertStrEq("a lost wave says its time", line, "Wave 3 lost after 3:12.480");

    char side[RENOWN_AOT_SIDE_LENGTH];
    strcopy(side, sizeof(side), g_RenownAotSide);
    bool runtime = g_RenownAotRuntime;
    bool active = g_PlaylistActive;
    int playlist = g_Playlist.playlist;
    int timedWave = g_InvasionTimedWave;
    float startedAt = g_InvasionWaveStartedAt;
    bool told = g_CvarInvasionWaveTime.BoolValue;

    g_RenownAotRuntime = true;
    strcopy(g_RenownAotSide, sizeof(g_RenownAotSide), "attack");
    g_PlaylistActive = true;
    g_Playlist.playlist = FindRenownPlaylist("invasion");
    g_CvarInvasionWaveTime.SetBool(true);
    DropRenownInvasionWaveTime();

    AssertFalse("no time without a wave", EndRenownInvasionWaveTime(true));
    StartRenownInvasionWaveTime(2);
    AssertEq("the wave in play is timed", g_InvasionTimedWave, 2);
    g_InvasionWaveStartedAt = 1.0;
    StartRenownInvasionWaveTime(2);
    AssertTrue("a wave reported twice keeps its time", g_InvasionWaveStartedAt == 1.0);
    AssertTrue("a won wave tells its time", EndRenownInvasionWaveTime(true));
    AssertFalse("and only once", EndRenownInvasionWaveTime(true));
    StartRenownInvasionWaveTime(2);
    AssertTrue("a lost wave tells its time", EndRenownInvasionWaveTime(false));
    StartRenownInvasionWaveTime(2);
    DropRenownInvasionWaveTime();
    AssertFalse("a reset mission tells none", EndRenownInvasionWaveTime(false));
    g_CvarInvasionWaveTime.SetBool(false);
    StartRenownInvasionWaveTime(3);
    AssertFalse("renown_invasion_wave_time 0 says nothing", EndRenownInvasionWaveTime(true));
    g_CvarInvasionWaveTime.SetBool(true);
    strcopy(g_RenownAotSide, sizeof(g_RenownAotSide), "defend");
    StartRenownInvasionWaveTime(3);
    AssertFalse("a Defend mission has no Invasion time", EndRenownInvasionWaveTime(true));

    g_CvarInvasionWaveTime.SetBool(told);
    g_InvasionTimedWave = timedWave;
    g_InvasionWaveStartedAt = startedAt;
    g_Playlist.playlist = playlist;
    g_PlaylistActive = active;
    g_RenownAotRuntime = runtime;
    strcopy(g_RenownAotSide, sizeof(g_RenownAotSide), side);
}
