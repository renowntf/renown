#if defined _RENOWN_WAVE_AFK_TESTS_INCLUDED
    #endinput
#endif
#define _RENOWN_WAVE_AFK_TESTS_INCLUDED

// AFK time in a wave: unit tests (RENOWN_TESTS builds only).
// Included from wave_afk.inc.

#if defined RENOWN_TESTS
// `seconds` of a fight, or of a break, with or without input.
void PassRenownAfkTestSeconds(RenownWaveAway merc, int seconds, bool fights, bool input)
{
    for (int second = 0; second < seconds; second++)
    {
        merc.Second(fights, input);
    }
}

// The clock of one merc.
public void RenownTest_WaveAfk()
{
    RenownWaveAway merc;
    PassRenownAfkTestSeconds(merc, RENOWN_AFK_JOIN_SECONDS, true, false);
    AssertEq("afk: the first seconds after joining do not count", merc.fought, 0);

    merc.Input();
    PassRenownAfkTestSeconds(merc, 40, true, true);
    AssertEq("afk: seconds fought", merc.fought, 40);
    AssertEq("afk: none with input", merc.away, 0);
    PassRenownAfkTestSeconds(merc, RENOWN_AFK_AFTER_SECONDS - 1, true, false);
    AssertEq("afk: not yet a moment before the limit", merc.away, 0);
    PassRenownAfkTestSeconds(merc, 1, true, false);
    AssertEq("afk: starts at the last input", merc.away, RENOWN_AFK_AFTER_SECONDS);
    PassRenownAfkTestSeconds(merc, 10, true, false);
    AssertEq("afk: goes on until an input", merc.away, 40);
    PassRenownAfkTestSeconds(merc, 5, true, true);
    AssertEq("afk: an input ends it", merc.away, 40);
    AssertEq("afk: of all seconds fought", merc.fought, 85);

    // An Engineer at a sentry: a key or a look now and then.
    merc.NewWave();
    for (int round = 0; round < 6; round++)
    {
        PassRenownAfkTestSeconds(merc, 20, true, false);
        PassRenownAfkTestSeconds(merc, 1, true, true);
    }
    AssertEq("afk: an input now and then is not AFK", merc.away, 0);

    // AFK since the break: the break does not count, the wave does at once.
    PassRenownAfkTestSeconds(merc, 60, false, false);
    merc.NewWave();
    AssertEq("afk: a break does not count", merc.fought, 0);
    PassRenownAfkTestSeconds(merc, 10, true, false);
    AssertEq("afk: from the wave's first second", merc.away, 10);
    PassRenownAfkTestSeconds(merc, 50, false, false);
    AssertEq("afk: dead time does not count", merc.away, 10);
    AssertEq("afk: dead time is no fight", merc.fought, 10);

    AssertFalse("afk: exactly half still counts", IsRenownAfkTooLong(50, 100, 50));
    AssertTrue("afk: more than half does not", IsRenownAfkTooLong(51, 100, 50));
    AssertFalse("afk: never AFK", IsRenownAfkTooLong(0, 0, 50));
    AssertFalse("afk: 100 turns it off", IsRenownAfkTooLong(100, 100, 100));

    int packed = PackRenownAfkWave(300, 660, true);
    AssertEq("afk: the time is kept", GetRenownAfkAway(packed), 300);
    AssertEq("afk: of the fight is kept", GetRenownAfkFought(packed), 660);
    packed = PackRenownAfkWave(90000, 90000, true);
    AssertEq("afk: a very long wave stays in bounds", GetRenownAfkAway(packed), RENOWN_AFK_MAX_AWAY);
}

void PlayRenownAfkTestWave(int client, int wave, int away, int fought)
{
    g_RunBestWave = wave;
    OpenRenownWaveCredit(wave);
    g_WaveAfk[client].away = away;
    g_WaveAfk[client].fought = fought;
    SettleRenownWaveCredit(wave);
}

// Who gets the waves and the run. From RenownTest_WaveCredit, with its
// stand-in mercs; it puts the run back.
void CheckRenownWaveAfkCredit(int afk, int mate)
{
    int share = GetRenownAfkShare();
    g_CvarAfkShare.IntValue = 50;
    strcopy(g_RunId, sizeof(g_RunId), "renown-test-wave-afk-1");
    g_RunStartWave = 1;
    g_RunCompleted = false;
    for (int client = 0; client <= MAXPLAYERS; client++)
    {
        g_WaveCreditTestOnRed[client] = client == afk || client == mate;
    }

    // AFK for most of wave 2 of 3.
    PlayRenownAfkTestWave(afk, 1, 0, 100);
    PlayRenownAfkTestWave(afk, 2, 80, 100);
    AssertFalse("afk wave: not theirs", RenownMercClearedWave(afk, 2));
    AssertFalse("afk wave: no contract", RenownMercEarnsEventCredit(afk, "mvm_wave_complete"));
    AssertTrue("afk wave: the others keep it", RenownMercClearedWave(mate, 2));
    AssertTrue("afk wave: the others' contract counts", RenownMercEarnsEventCredit(mate, "mvm_wave_complete"));
    PlayRenownAfkTestWave(afk, 3, 40, 100);
    AssertTrue("afk for less than half: the wave counts", RenownMercClearedWave(afk, 3));
    AssertTrue("one AFK wave: the run is still theirs", RenownMercCompletedRun(afk));
    int away, fought;
    GetRenownRunAfk(afk, away, fought);
    AssertEq("the run's AFK time", away, 120);
    AssertEq("of the run's fights", fought, 300);

    // They leave and come back in the break.
    RenownWaveCreditClientLeft(afk, "76561190000000002");
    AssertFalse("the slot forgets who left", WasRenownWaveAfk(afk, 2));
    RenownWaveCreditClientJoined(afk);
    RestoreRenownWaveCredit(afk, "76561190000000002");
    AssertTrue("back in the run: the AFK time too", WasRenownWaveAfk(afk, 2) && RenownMercCompletedRun(afk));

    // Wave 3 is played again, AFK this time: more than half of the run.
    PlayRenownAfkTestWave(afk, 3, 100, 100);
    AssertTrue("afk for most of the run", IsRenownRunAfk(afk));
    AssertFalse("afk for most of the run: not their run", RenownMercCompletedRun(afk));
    AssertTrue("afk for most of the run: the others' run", RenownMercCompletedRun(mate));

    strcopy(g_RunId, sizeof(g_RunId), "renown-test-wave-afk-2");
    EnsureRenownWaveCreditRun();
    AssertFalse("a new run has no AFK time", WasRenownWaveAfk(afk, 2));
    g_CvarAfkShare.IntValue = share;
}
#endif
