#if defined _RENOWN_SIDEQUEST_GUARD_TESTS_INCLUDED
    #endinput
#endif
#define _RENOWN_SIDEQUEST_GUARD_TESTS_INCLUDED

// Tests of the guard on the side quests' Engineers and Courier
// (sidequest/guard.inc): its rules alone. Run from sidequest_tests.inc.

void RunRenownSideQuestGuardTests()
{
    RunRenownTestSuite("side quest guard", RenownTest_SideQuestGuard);
}

// Seconds an Engineer lasts with robots hitting it for damage every 0.1 s.
float SqGuardTestSeconds(int health, float share, float damage)
{
    float left = float(health);
    float limit = left * share;
    float recent = 0.0;
    float seconds = 0.0;
    while (left > 0.0 && seconds < 600.0)
    {
        left -= SqGuardHit(damage, recent, 0.1, limit);
        seconds += 0.1;
    }
    return seconds;
}

public void RenownTest_SideQuestGuard()
{
    AssertTrue("the shield holds while no merc came", SqGuardShieldHolds(10.0, -1.0, 30.0, 8.0));
    AssertFalse("but not for ever", SqGuardShieldHolds(30.0, -1.0, 30.0, 8.0));
    AssertTrue("a merc near leaves the head start", SqGuardShieldHolds(29.0, 0.0, 30.0, 8.0));
    AssertTrue("a merc near late still gets all of it", SqGuardShieldHolds(34.0, 5.0, 30.0, 8.0));
    AssertFalse("then it is over", SqGuardShieldHolds(12.0, 8.0, 30.0, 8.0));
    AssertFalse("a wait of 0 is no shield", SqGuardShieldHolds(0.0, -1.0, 0.0, 8.0));

    float recent = 0.0;
    AssertEq("a small hit counts whole", RoundToNearest(SqGuardHit(12.0, recent, 1.0, 40.0)), 12);
    AssertEq("a big one only up to the limit", RoundToNearest(SqGuardHit(500.0, recent, 0.0, 40.0)), 28);
    AssertEq("nothing more in the same moment", RoundToNearest(SqGuardHit(500.0, recent, 0.0, 40.0)), 0);
    AssertEq("half a second later half the limit", RoundToNearest(SqGuardHit(500.0, recent, 0.51, 40.0)), 20);
    AssertEq("a long rest saves up one second, not more", RoundToNearest(SqGuardHit(500.0, recent, 60.0, 40.0)), 40);

    float one = SqGuardTestSeconds(400, 0.08, 300.0);
    float ten = SqGuardTestSeconds(1200, 0.08, 3000.0);
    AssertTrue("under heavy fire an Engineer lasts over 10 s", one > 10.0);
    AssertTrue("and one nobody defends dies within 20 s", one < 20.0);
    AssertTrue("with ten mercs' robots it is the same", ten > 10.0 && ten < 20.0);

    AssertTrue("the wanted spot scores 0", SqGuardSpotScore(900.0, 600.0, 900.0, 600.0) == 0.0);
    AssertTrue("a spot across the map scores worse than one near", SqGuardSpotScore(4000.0, 3000.0, 900.0, 600.0) > SqGuardSpotScore(1100.0, 500.0, 900.0, 600.0));
    AssertTrue("with no merc and no other, any spot is as good", SqGuardSpotScore(-1.0, -1.0, 900.0, 600.0) == 0.0);

    AssertEq("nobody is guarded by default", SqGuardSlot(0), -1);
}
