#if defined _RENOWN_EXTRA_CASH_TESTS_INCLUDED
    #endinput
#endif
#define _RENOWN_EXTRA_CASH_TESTS_INCLUDED

// Extra cash after a round start and a Refund (extra_cash.inc, #990). Test
// build only. Run from RenownTest_ExpCash (exp_roster_tests.inc).

#if defined RENOWN_TESTS
void RunRenownExtraCashTests()
{
    AssertEq("extra: on top of TF2's own count", RenownCashWithExtra(400, 250), 650);
    AssertEq("extra: pays for what TF2 thinks is a debt", RenownCashWithExtra(-600, 900), 300);
    AssertEq("extra: never below 0", RenownCashWithExtra(-600, 100), 0);
    AssertEq("extra: stops at TF2's cap", RenownCashWithExtra(29000, 5000), RENOWN_CASH_REGEN_CAP);
    AssertEq("extra: never takes cash away", RenownCashWithExtra(31000, 500), 31000);

    AssertEq("extra: a lost wave goes back to the last cleared one", RenownExtraCashAfterReset(900, 500, 3, true, false), 500);
    AssertEq("extra: endless MvM keeps it all", RenownExtraCashAfterReset(900, 500, 3, true, true), 900);
    AssertEq("extra: the second reset of one lost wave changes nothing", RenownExtraCashAfterReset(500, 500, 3, false, false), 500);
    AssertEq("extra: a mission from wave 1 starts without", RenownExtraCashAfterReset(900, 500, 1, false, true), 0);
    AssertEq("extra: a lost first wave too", RenownExtraCashAfterReset(900, 0, 1, true, false), 0);

    int merc = CreateRenownExpTestMerc("Extra Cash");
    AssertTrue("extra: a stand-in merc", merc > 0);
    bool live = g_LiveWaveRunning;
    g_LiveWaveRunning = true;
    ForgetRenownExtraCash(merc);
    SetEntProp(merc, Prop_Send, "m_nCurrency", 500);
    AddRenownExtraCash(merc, 250);
    int paid = GetEntProp(merc, Prop_Send, "m_nCurrency");
    int counted = g_ExtraCash[merc];
    int clearedInWave = g_ExtraCashAtClear[merc];
    g_LiveWaveRunning = false;
    AddRenownExtraCash(merc, 50);
    int clearedAfter = g_ExtraCashAtClear[merc];
    g_LiveWaveRunning = live;

    // TF2 starts the round and sets its own count.
    SetEntProp(merc, Prop_Send, "m_nCurrency", 500);
    Frame_RenownExtraCash();
    int afterRound = GetEntProp(merc, Prop_Send, "m_nCurrency");

    // A Refund that TF2 ignored, then one that it did.
    HoldRenownRefundCash(merc, "MVM_Respec");
    int held = GetEntProp(merc, Prop_Send, "m_nCurrency");
    SettleRenownRefundCash(merc);
    int ignored = GetEntProp(merc, Prop_Send, "m_nCurrency");
    HoldRenownRefundCash(merc, "MVM_Respec");
    SetEntProp(merc, Prop_Send, "m_nCurrency", 700);
    SettleRenownRefundCash(merc);
    int refunded = GetEntProp(merc, Prop_Send, "m_nCurrency");
    HoldRenownRefundCash(merc, "MVM_Upgrade");
    SettleRenownRefundCash(merc);
    int bought = GetEntProp(merc, Prop_Send, "m_nCurrency");

    SetEntProp(merc, Prop_Send, "m_nCurrency", RENOWN_CASH_REGEN_CAP - 10);
    AddRenownExtraCash(merc, 250);
    int capped = g_ExtraCash[merc];
    ForgetRenownExtraCash(merc);
    int forgotten = g_ExtraCash[merc] + g_ExtraCashAtClear[merc];
    DropRenownExpTestMerc(merc);

    AssertEq("extra: paid at once", paid, 750);
    AssertEq("extra: counted", counted, 250);
    AssertEq("extra: not part of a cleared wave yet", clearedInWave, 0);
    AssertEq("extra: paid between two waves it is", clearedAfter, 50);
    AssertEq("extra: back after a round start", afterRound, 800);
    AssertEq("extra: a Refund is marked", held, RENOWN_REFUND_MARK);
    AssertEq("extra: a Refund TF2 ignored changes nothing", ignored, 800);
    AssertEq("extra: back after a Refund", refunded, 1000);
    AssertEq("extra: a purchase is left alone", bought, 1000);
    AssertEq("extra: only what fits under the cap counts", capped, 310);
    AssertEq("extra: gone with the merc", forgotten, 0);
}
#endif
