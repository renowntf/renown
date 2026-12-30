#if defined _RENOWN_NO_RESPAWN_LEAVERS_TESTS_INCLUDED
    #endinput
#endif
#define _RENOWN_NO_RESPAWN_LEAVERS_TESTS_INCLUDED

// Mercs who leave while down: unit tests (RENOWN_TESTS builds only).
// Included from no_respawn_leavers.inc.

#if defined RENOWN_TESTS
// Called from tests.inc.
stock void RunRenownLeaverTests()
{
    RunRenownTestSuite("mercs who leave while down", RenownTest_NoRespawnLeavers);
}

public void RenownTest_NoRespawnLeavers()
{
    ArrayList leavers = new ArrayList(sizeof(RenownLeaver));
    float first[3] = { 100.0, 200.0, 300.0 };
    float second[3] = { 1.0, 2.0, 3.0 };
    RenownLeaver leaver;

    AssertEq("leavers: nobody left", FindRenownLeaver(leavers, 11), -1);
    AssertEq("leavers: no list yet", FindRenownLeaver(null, 11), -1);
    AddRenownLeaver(leavers, 0, first);
    AssertEq("leavers: a bot has no account", leavers.Length, 0);

    AddRenownLeaver(leavers, 11, first);
    AddRenownLeaver(leavers, 22, second);
    AssertEq("leavers: two left", leavers.Length, 2);
    AssertEq("leavers: found by account", FindRenownLeaver(leavers, 22), 1);
    AssertEq("leavers: someone else is not held", FindRenownLeaver(leavers, 33), -1);

    // Back with a grave, told, and gone again before a revive.
    leavers.GetArray(0, leaver);
    leaver.placed = true;
    leaver.putDown = true;
    leaver.told = true;
    leaver.tries = 2;
    leavers.SetArray(0, leaver);
    AddRenownLeaver(leavers, 11, second);
    AssertEq("leavers: leaving again adds nobody", leavers.Length, 2);
    leavers.GetArray(0, leaver);
    AssertEq("leavers: the first spot stays", RoundToNearest(leaver.spot[0]), 100);
    AssertFalse("leavers: the grave went with them", leaver.placed);
    AssertFalse("leavers: they can be put down again", leaver.putDown);
    AssertEq("leavers: the tries start again", leaver.tries, 0);
    AssertTrue("leavers: they are told once", leaver.told);

    AssertTrue("leavers: a revive lets them go", ForgetRenownLeaver(leavers, 11));
    AssertFalse("leavers: only once", ForgetRenownLeaver(leavers, 11));
    AssertEq("leavers: the other one stays held", FindRenownLeaver(leavers, 22), 0);
    delete leavers;

    AssertFalse("leavers: down while others stand", RenownLeaverMayStand(true, 2));
    AssertFalse("leavers: alone in a wave they count as down", RenownLeaverMayStand(true, 0));
    AssertFalse("leavers: between waves someone can revive them", RenownLeaverMayStand(false, 1));
    AssertTrue("leavers: alone between waves they stand up", RenownLeaverMayStand(false, 0));

    AssertEq("leavers: a grave that was gone at once", CountRenownLeaverTries(0, 0.2), 1);
    AssertEq("leavers: the third one", CountRenownLeaverTries(2, 0.2), RENOWN_LEAVER_GRAVE_TRIES);
    AssertEq("leavers: a grave that lasted starts the count again", CountRenownLeaverTries(2, 60.0), 1);
}
#endif
