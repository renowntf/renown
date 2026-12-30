#if defined _RENOWN_GAUNTLET_LATE_TESTS_INCLUDED
    #endinput
#endif
#define _RENOWN_GAUNTLET_LATE_TESTS_INCLUDED

// Gauntlet with a party (renowntf/renown#242): the catch-up perks of a merc
// who joins late, and the join itself between waves and after a lost wave.
// Test build only, included from gauntlet_tests.inc.

// How many perk levels a build holds.
int CountRenownTestPerkLevels(const int[] levels)
{
    int total = 0;
    for (int perk = 0; perk < view_as<int>(Perk_Count); perk++)
    {
        total += levels[perk];
    }
    return total;
}

public void RenownTest_GauntletLatePerks()
{
    bool excluded[Perk_Count];
    excluded[Perk_SparePart] = true;
    int none[Perk_Count];
    AssertEq("no wave cleared yet: no perks", RollRenownGauntletLatePerks("srv1:run42", 0, 10, 123456789, "soldier", 5, excluded, none), 0);
    AssertEq("renown_gauntlet_late_perks 0: no perks", RollRenownGauntletLatePerks("srv1:run42", 6, 0, 123456789, "soldier", 5, excluded, none), 0);
    AssertEq("and none are held", CountRenownTestPerkLevels(none), 0);

    int six[Perk_Count], again[Perk_Count], capped[Perk_Count];
    AssertEq("6 waves cleared: 6 perks", RollRenownGauntletLatePerks("srv1:run42", 6, 10, 123456789, "soldier", 5, excluded, six), 6);
    AssertEq("one level each", CountRenownTestPerkLevels(six), 6);
    RollRenownGauntletLatePerks("srv1:run42", 6, 10, 123456789, "soldier", 5, excluded, again);
    int different = 0;
    for (int perk = 0; perk < view_as<int>(Perk_Count); perk++)
    {
        different += six[perk] == again[perk] ? 0 : 1;
    }
    AssertEq("leaving and coming back gives the same build", different, 0);
    AssertEq("40 waves cleared: the most is 10", RollRenownGauntletLatePerks("srv1:run42", 40, 10, 123456789, "soldier", 5, excluded, capped), 10);

    // One wave cleared: the first offer of that wave's own roll.
    int empty[Perk_Count], one[Perk_Count];
    int offers[RENOWN_GAUNTLET_OFFERS];
    RenownGauntletRollOffer("srv1:run42", 1, 123456789, empty, "soldier", false, excluded, offers);
    RollRenownGauntletLatePerks("srv1:run42", 1, 10, 123456789, "soldier", 5, excluded, one);
    AssertEq("the first offer, as when the time runs out", one[offers[0]], 1);

    // Over many mercs: never a Spare Part, never past a perk's max level.
    int parts = 0, past = 0;
    for (int account = 1; account <= 200; account++)
    {
        int levels[Perk_Count];
        RollRenownGauntletLatePerks("mvm_test-1", 25, 15, account * 7919, "medic", 5, excluded, levels);
        parts += levels[Perk_SparePart];
        for (int perk = 0; perk < view_as<int>(Perk_Count); perk++)
        {
            past += levels[perk] > g_RenownPerkMaxLevel[perk] ? 1 : 0;
        }
    }
    AssertEq("never a Spare Part", parts, 0);
    AssertEq("never past a max level", past, 0);
}

// The merc's perk levels in the run.
int CountRenownTestMercPerks(int client)
{
    int total = 0;
    for (int perk = 0; perk < view_as<int>(Perk_Count); perk++)
    {
        total += GetRenownPerkLevel(client, view_as<RenownPerk>(perk));
    }
    return total;
}

// One merc is in a run three waves deep. A second joins between waves, and a
// third after the squad lost a wave.
public void RenownTest_GauntletLateJoin()
{
    RenownMode savedMode = g_Mode;
    bool savedRun = g_RunActive, savedWave = g_LiveWaveRunning;
    bool savedLocked = g_GauntletLocked, savedLive = g_GauntletWaveLive;
    int savedDepth = g_GauntletDepth, savedParts = g_GauntletSpareParts;
    RenownObjective savedOff = g_RenownObjectiveOff;
    char savedObjective[16];
    g_CvarObjective.GetString(savedObjective, sizeof(savedObjective));
    int savedSquad[MAXPLAYERS + 1];
    for (int client = 0; client <= MAXPLAYERS; client++)
    {
        savedSquad[client] = g_GauntletSquadUserId[client];
    }

    int first = CreateRenownExpTestMerc("Gauntlet A");
    int second = CreateRenownExpTestMerc("Gauntlet B");
    int third = CreateRenownExpTestMerc("Gauntlet C");
    bool made = first > 0 && second > 0 && third > 0;
    bool heldSecond, heldThird, lockedAfterLoss, liveAfterLoss = true;
    int before, between, after, depthAfterLoss, secondPerks, thirdPerks, keptPerks, partsAfter;
    if (made)
    {
        g_Mode = Mode_Expedition;
        g_RenownObjectiveOff = RenownObjective_None;
        g_CvarObjective.SetString("gauntlet");
        g_RunActive = true;
        g_LiveWaveRunning = false;
        ResetRenownGauntletSquad();
        g_GauntletLocked = true;
        g_GauntletWaveLive = false;
        g_GauntletDepth = 3;
        g_GauntletSpareParts = 2;
        g_GauntletSquadUserId[first] = GetClientUserId(first);
        before = CountRenownGauntletSquad();

        // Between waves 3 and 4.
        heldSecond = HoldRenownGauntletJoin(second);
        between = CountRenownGauntletSquad();
        TickRenownGauntletLate();
        secondPerks = CountRenownTestMercPerks(second);

        // Wave 4 is lost: the run and its squad go on.
        g_LiveWaveRunning = true;
        g_GauntletWaveLive = true;
        Event event = CreateEvent("mvm_wave_failed", true);
        if (event != null)
        {
            HandleRenownGameEvent(event, "mvm_wave_failed");
            event.Cancel();
        }
        lockedAfterLoss = g_GauntletLocked && g_RunActive;
        liveAfterLoss = IsRenownGauntletWaveLive();
        depthAfterLoss = g_GauntletDepth;
        heldThird = HoldRenownGauntletJoin(third);
        after = CountRenownGauntletSquad();
        TickRenownGauntletLate();
        thirdPerks = CountRenownTestMercPerks(third);
        keptPerks = CountRenownTestMercPerks(second);
        partsAfter = g_GauntletSpareParts;
    }

    // The stand-ins leave as strangers to the run.
    ResetRenownGauntletMerc(first);
    ResetRenownGauntletMerc(second);
    ResetRenownGauntletMerc(third);
    g_CvarObjective.SetString(savedObjective);
    g_RenownObjectiveOff = savedOff;
    g_Mode = savedMode;
    g_RunActive = savedRun;
    g_LiveWaveRunning = savedWave;
    g_GauntletLocked = savedLocked;
    g_GauntletWaveLive = savedLive;
    g_GauntletDepth = savedDepth;
    g_GauntletSpareParts = savedParts;
    for (int client = 0; client <= MAXPLAYERS; client++)
    {
        g_GauntletSquadUserId[client] = savedSquad[client];
    }
    // At once: a plain kick keeps the slot until the next frame.
    int mercs[3];
    mercs[0] = third;
    mercs[1] = second;
    mercs[2] = first;
    for (int index = 0; index < 3; index++)
    {
        if (mercs[index] > 0)
        {
            ClearRenownSession(mercs[index]);
            KickClientEx(mercs[index], "Renown test");
        }
    }

    AssertTrue("three stand-in mercs", made);
    AssertEq("one merc starts the run", before, 1);
    AssertFalse("a merc who comes between waves is let in", heldSecond);
    AssertEq("and is in the squad", between, 2);
    AssertEq("with a perk for each of the 3 waves", secondPerks, 3);
    AssertTrue("a lost wave keeps the run", lockedAfterLoss);
    AssertEq("and its depth", depthAfterLoss, 3);
    AssertFalse("and no wave is played in the setup after it", liveAfterLoss);
    AssertFalse("a merc who comes after a lost wave is let in", heldThird);
    AssertEq("and is in the squad too", after, 3);
    AssertEq("with a perk for each of the 3 waves", thirdPerks, 3);
    AssertEq("the others keep theirs, and get no more", keptPerks, 3);
    AssertTrue("a late merc brings no Spare Part", partsAfter <= 2);
}
