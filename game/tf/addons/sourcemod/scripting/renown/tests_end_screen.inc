#if defined _RENOWN_TESTS_END_SCREEN_INCLUDED
    #endinput
#endif
#define _RENOWN_TESTS_END_SCREEN_INCLUDED

// Unit tests: the end screen's link and the map hold (end_screen.inc), and
// the rating questions after it.
// Included from tests.inc.

public void RenownTest_EndScreen()
{
    char savedSite[256], url[320];
    GetConVarString(g_CvarPublicMotdUrl, savedSite, sizeof(savedSite));
    float savedHold = GetConVarFloat(g_CvarEndScreenHold);

    ResetRenownEndScreen();
    strcopy(g_EndScreenRunId, sizeof(g_EndScreenRunId), "mvm_decoy-1796000000");
    SetConVarString(g_CvarPublicMotdUrl, "https://renown.tf/");
    FormatRenownEndScreenUrl(url, sizeof(url));
    AssertStrEq("link with a trailing slash", url, "https://renown.tf/match?runId=mvm_decoy-1796000000");
    SetConVarString(g_CvarPublicMotdUrl, "https://renown.tf");
    FormatRenownEndScreenUrl(url, sizeof(url));
    AssertStrEq("link without one", url, "https://renown.tf/match?runId=mvm_decoy-1796000000");
    FormatRenownEndScreenChatLink(url, sizeof(url));
    AssertStrEq("chat link is short, no scheme or query", url, "renown.tf/m/mvm_decoy-1796000000");

    AssertFalse("no hold before any end screen opened", RenownEndScreensHoldMap());

    // The jump key closes the window, so a jumping merc gets it later.
    AssertTrue("opens for a merc who never jumped", RenownEndScreenMayOpen(100.0, 0.0, 100.0));
    AssertFalse("waits for one who just jumped", RenownEndScreenMayOpen(100.0, 99.5, 100.0));
    AssertTrue("opens once the jump key rests", RenownEndScreenMayOpen(100.5, 99.5, 100.0));
    AssertTrue("opens in the end for one who never stops", RenownEndScreenMayOpen(106.0, 106.0, 100.0));

    int merc = CreateFakeClient("Renown End Screen Test");
    AssertTrue("stand-in joined", merc > 0);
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

    KickClient(merc);
    SetConVarString(g_CvarPublicMotdUrl, savedSite);
    SetConVarFloat(g_CvarEndScreenHold, savedHold);
    ResetRenownEndScreen();

    // What the merc is asked once the window closes (ratings_tests.inc).
    RunRenownRatingTests();
}
