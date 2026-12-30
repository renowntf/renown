#if defined _RENOWN_TESTS_END_SCREEN_INCLUDED
    #endinput
#endif
#define _RENOWN_TESTS_END_SCREEN_INCLUDED

// Unit tests: the end screen's link and the map hold (end_screen.inc), and
// the rating questions after it.
// Included from tests.inc.

// An Expedition ends: the session closes first, then the end screens are due.
// The merc's page is their own session's, the only run saved for them.
void TestRenownEndScreenOwnRun(int merc)
{
    RenownMode savedMode = g_Mode;
    bool savedEndScreen = GetConVarBool(g_CvarEndScreen);
    char savedRunId[64], url[320];
    strcopy(savedRunId, sizeof(savedRunId), g_RunId);
    SetConVarBool(g_CvarEndScreen, true);

    g_Mode = Mode_Expedition;
    strcopy(g_RunId, sizeof(g_RunId), "cp_outpost-1796000000");
    g_ExpSessionUserId[merc] = GetClientUserId(merc);
    g_ExpSessionStartedAt[merc] = GetTime();
    strcopy(g_ExpSessionRunId[merc], sizeof(g_ExpSessionRunId[]), "cp_outpost-s1796000123");
    EndRenownSession(merc, "test");
    OnRenownEndScreenRunEnded();
    FormatRenownEndScreenUrl(merc, url, sizeof(url));
    AssertStrEq("an Expedition merc's page is their session's", url, "https://renown.tf/match?runId=cp_outpost-s1796000123");
    FormatRenownEndScreenChatLink(merc, url, sizeof(url));
    AssertStrEq("and so is their chat link", url, "renown.tf/m/cp_outpost-s1796000123");
    g_EndScreenOwnUserId[merc]++;
    FormatRenownEndScreenChatLink(merc, url, sizeof(url));
    AssertStrEq("never the session of who had the slot before", url, "renown.tf/m/cp_outpost-1796000000");
    g_EndScreenOwnUserId[merc]--;

    g_Mode = Mode_Rift;
    strcopy(g_RunId, sizeof(g_RunId), "mvm_decoy-1796000000");
    OnRenownEndScreenRunEnded();
    FormatRenownEndScreenChatLink(merc, url, sizeof(url));
    AssertStrEq("a Mission after it is the squad's run again", url, "renown.tf/m/mvm_decoy-1796000000");

    // Stops the timer of these run ends.
    g_EndScreenTimerRun++;
    ResetRenownEndScreen();
    strcopy(g_RunId, sizeof(g_RunId), savedRunId);
    SetConVarBool(g_CvarEndScreen, savedEndScreen);
    g_Mode = savedMode;
}

public void RenownTest_EndScreen()
{
    char savedSite[256], url[320];
    GetConVarString(g_CvarPublicMotdUrl, savedSite, sizeof(savedSite));
    float savedHold = GetConVarFloat(g_CvarEndScreenHold);

    ResetRenownEndScreen();
    strcopy(g_EndScreenRunId, sizeof(g_EndScreenRunId), "mvm_decoy-1796000000");
    SetConVarString(g_CvarPublicMotdUrl, "https://renown.tf/");
    FormatRenownEndScreenUrl(0, url, sizeof(url));
    AssertStrEq("link with a trailing slash", url, "https://renown.tf/match?runId=mvm_decoy-1796000000");
    SetConVarString(g_CvarPublicMotdUrl, "https://renown.tf");
    FormatRenownEndScreenUrl(0, url, sizeof(url));
    AssertStrEq("link without one", url, "https://renown.tf/match?runId=mvm_decoy-1796000000");
    FormatRenownEndScreenChatLink(0, url, sizeof(url));
    AssertStrEq("chat link is short, no scheme or query", url, "renown.tf/m/mvm_decoy-1796000000");

    AssertFalse("no hold before any end screen opened", RenownEndScreensHoldMap());

    // The jump key closes the window, so a jumping merc gets it later.
    AssertTrue("opens for a merc who never jumped", RenownEndScreenMayOpen(100.0, 0.0, 100.0));
    AssertFalse("waits for one who just jumped", RenownEndScreenMayOpen(100.0, 99.5, 100.0));
    AssertTrue("opens once the jump key rests", RenownEndScreenMayOpen(100.5, 99.5, 100.0));
    AssertTrue("opens in the end for one who never stops", RenownEndScreenMayOpen(106.0, 106.0, 100.0));

    int merc = CreateFakeClient("Renown End Screen Test");
    AssertTrue("stand-in joined", merc > 0);
    TestRenownEndScreenOwnRun(merc);
    SetConVarFloat(g_CvarEndScreenHold, 60.0);
    g_EndScreenOpenedAt = GetEngineTime();
    g_EndScreenUserId[merc] = GetClientUserId(merc);
    AssertTrue("open end screen", IsRenownEndScreenOpen(merc));
    AssertTrue("an open end screen holds the map", RenownEndScreensHoldMap());

    // The slot passes to someone else: their screen is not the old one.
    g_EndScreenUserId[merc] = GetClientUserId(merc) + 1;
    AssertFalse("another user id in the slot", IsRenownEndScreenOpen(merc));
    AssertFalse("so nothing holds the map", RenownEndScreensHoldMap());

    g_EndScreenUserId[merc] = GetClientUserId(merc);
    g_EndScreenOpenedAt = GetEngineTime() - 61.0;
    AssertFalse("the hold runs out", RenownEndScreensHoldMap());

    // Closing the window clears it.
    g_EndScreenOpenedAt = GetEngineTime();
    OnRenownMotdClosed(merc, "closed_htmlpage", 0);
    AssertFalse("closed end screen", IsRenownEndScreenOpen(merc));
    AssertFalse("a closed end screen releases the map", RenownEndScreensHoldMap());

    // Escape reports no close: the first move after a quiet look tells.
    g_EndScreenUserId[merc] = GetClientUserId(merc);
    g_RenownMotdOpenedAt[merc] = g_EndScreenOpenedAt - 5.0;
    g_RenownMotdHudQuiet[merc] = true;
    g_RenownJoinMotdUserId[merc] = GetClientUserId(merc);
    LookRenownMotdHud(merc, IN_FORWARD);
    AssertEq("the join window is over, so the team menu had its turn", g_RenownJoinMotdUserId[merc], 0);
    AssertTrue("a window from before the run end is not the end screen", IsRenownEndScreenOpen(merc));
    g_RenownMotdOpenedAt[merc] = g_EndScreenOpenedAt;
    LookRenownMotdHud(merc, 0);
    AssertTrue("a merc who only reads keeps it open", IsRenownEndScreenOpen(merc));
    LookRenownMotdHud(merc, IN_FORWARD);
    AssertFalse("one who moves again closed it with Escape", IsRenownEndScreenOpen(merc));
    AssertFalse("and that releases the map too", RenownEndScreensHoldMap());

    KickClient(merc);
    SetConVarString(g_CvarPublicMotdUrl, savedSite);
    SetConVarFloat(g_CvarEndScreenHold, savedHold);
    ResetRenownEndScreen();

    // What the merc is asked once the window closes (ratings_tests.inc).
    RunRenownRatingTests();
}
