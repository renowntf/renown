#if defined _RENOWN_AFK_KICK_TESTS_INCLUDED
    #endinput
#endif
#define _RENOWN_AFK_KICK_TESTS_INCLUDED

// Unit tests of moving an AFK merc out (afk_kick.inc). Test build only,
// included and run from seat_hold_tests.inc.

// `seconds` that count, without input. Returns the last step.
RenownAfkKickStep PassRenownAfkKickSeconds(RenownAfkKickClock merc, int seconds, bool movable)
{
    RenownAfkKickStep step = RenownAfkKick_None;
    for (int second = 0; second < seconds; second++)
    {
        step = merc.Second(movable, 180, 30);
    }
    return step;
}

public void RenownTest_AfkKick()
{
    RenownAfkKickClock merc;
    AssertTrue("afk kick: nothing before the warning", PassRenownAfkKickSeconds(merc, 149, true) == RenownAfkKick_None);
    AssertTrue("afk kick: warned 30 s before", PassRenownAfkKickSeconds(merc, 1, true) == RenownAfkKick_Warn);
    AssertTrue("afk kick: then a countdown", PassRenownAfkKickSeconds(merc, 29, true) == RenownAfkKick_Count);
    AssertTrue("afk kick: moved out at the limit", PassRenownAfkKickSeconds(merc, 1, true) == RenownAfkKick_Kick);

    // Any input starts again from 0, the warning too.
    merc.Input();
    PassRenownAfkKickSeconds(merc, 179, true);
    merc.Input();
    AssertEq("afk kick: an input starts again", merc.idle, 0);
    AssertTrue("afk kick: and the warning comes again", PassRenownAfkKickSeconds(merc, 150, true) == RenownAfkKick_Warn);

    // Staff, or alone on the server: never moved out, and never without the
    // whole warning once that changes.
    merc.Input();
    AssertTrue("afk kick: alone, nothing happens", PassRenownAfkKickSeconds(merc, 1000, false) == RenownAfkKick_None);
    AssertTrue("afk kick: with company the warning comes first", PassRenownAfkKickSeconds(merc, 1, true) == RenownAfkKick_Warn);
    AssertTrue("afk kick: alone in the warning takes it back", PassRenownAfkKickSeconds(merc, 20, false) == RenownAfkKick_None);
    AssertTrue("afk kick: then it starts again", PassRenownAfkKickSeconds(merc, 1, true) == RenownAfkKick_Warn);

    // Off, and a limit that is lowered in the middle.
    AssertTrue("afk kick: off", merc.Second(true, 0, 0) == RenownAfkKick_None && merc.idle == 0);
    merc.idle = 500;
    AssertTrue("afk kick: a lower limit still warns first", merc.Second(true, 180, 30) == RenownAfkKick_Warn);
    AssertEq("afk kick: with all of its seconds", merc.idle, 150);

    AssertEq("afk kick: 0 is off", GetRenownAfkKickLimit(0), 0);
    AssertEq("afk kick: a minute at least", GetRenownAfkKickLimit(5), RENOWN_AFK_KICK_SHORTEST);
    AssertEq("afk kick: a longer limit stays", GetRenownAfkKickLimit(360), 360);
    AssertEq("afk kick: the warning fits a short limit", GetRenownAfkKickWarning(120, 60), 30);
    AssertEq("afk kick: the warning as set", GetRenownAfkKickWarning(30, 180), 30);

    char normal[16], expedition[16];
    g_CvarAfkKick.GetDefault(normal, sizeof(normal));
    g_CvarAfkKickExpedition.GetDefault(expedition, sizeof(expedition));
    AssertTrue("afk kick: Expeditions are longer", StringToInt(expedition) > StringToInt(normal));
}

// The slot of a merc who was moved out opens at once and is taken once.
public void RenownTest_AfkKickSlot()
{
    bool savedRun = g_RunActive;
    RenownMode savedMode = g_Mode;
    int savedOpened = g_SeatsOpened;
    int savedFreed = g_AfkSlotsFreed;
    float savedFreedAt = g_AfkSlotFreedAt;
    g_SeatCount = 0;
    g_SeatsOpened = 0;
    ClearRenownCrew();

    // Outside a run nobody is reported and nothing stays held.
    g_Mode = Mode_Rift;
    g_RunActive = false;
    AddRenownFullSlotTestHold(RENOWN_SEAT_TEST_A, GetTime());
    AddRenownFullSlotTestHold(RENOWN_SEAT_TEST_B, GetTime());
    AddRenownCrewMember(RENOWN_SEAT_TEST_A);
    AddRenownCrewMember(RENOWN_SEAT_TEST_B);
    OpenRenownAfkSlot(RENOWN_SEAT_TEST_A, "AFK merc", false);
    bool seatA = FindRenownSeatHold(RENOWN_SEAT_TEST_A) != -1;
    bool seatB = FindRenownSeatHold(RENOWN_SEAT_TEST_B) != -1;
    bool crewA = IsRenownCrewHeldFor(RENOWN_SEAT_TEST_A);
    bool crewB = IsRenownCrewHeldFor(RENOWN_SEAT_TEST_B);
    int opened = g_SeatsOpened;
    bool crewOn = g_CvarCrewHold.IntValue > 0;

    g_AfkSlotsFreed = 1;
    g_AfkSlotFreedAt = 1000.0;
    bool before = TakeRenownAfkSlot(60.0, 1010.0);
    bool after = TakeRenownAfkSlot(5.0, 1010.0);
    bool twice = TakeRenownAfkSlot(5.0, 1010.0);

    ClearRenownCrew();
    g_SeatCount = 0;
    g_SeatsOpened = savedOpened;
    g_AfkSlotsFreed = savedFreed;
    g_AfkSlotFreedAt = savedFreedAt;
    g_RunActive = savedRun;
    g_Mode = savedMode;

    AssertFalse("afk slot: no seat is held for them", seatA);
    AssertFalse("afk slot: nor a slot with the crew", crewA);
    AssertTrue("afk slot: the others keep their seat", seatB);
    AssertEq("afk slot: and their place in the crew", crewB, crewOn);
    AssertEq("afk slot: outside a run it is no open seat", opened, 0);
    AssertFalse("afk slot: a merc who was there before does not take it", before);
    AssertTrue("afk slot: one who joined after does", after);
    AssertFalse("afk slot: only once", twice);
}
