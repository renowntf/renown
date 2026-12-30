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

// #896: the map waits for the rating a merc is at, at most 15 seconds after
// they closed their end screen and never past the hold.
void TestRenownRatingHold(int merc)
{
    int userId = GetClientUserId(merc), savedMenu = g_RatingMenuUserId[merc];
    float savedHold = GetConVarFloat(g_CvarEndScreenHold), now = GetEngineTime();
    SetConVarFloat(g_CvarEndScreenHold, 60.0);
    ResetRenownEndScreen();
    g_EndScreenOpenedAt = now;

    // A bot closes it: no menu opens for one, so nothing waits.
    g_EndScreenUserId[merc] = userId;
    OnRenownMotdClosed(merc, "closed_htmlpage", 0);
    float until = g_EndScreenRatingUntil[merc];
    bool bot = RenownEndScreensHoldMap();
    // From here on the stand-in counts as a merc with the question open.
    g_RatingMenuUserId[merc] = userId;
    bool open = RenownEndScreensHoldMap();
    float told = g_EndScreenHoldUntil;
    // Their end screen again: the map can wait for the whole hold.
    g_EndScreenUserId[merc] = userId;
    RenownEndScreensHoldMap();
    float toldAgain = g_EndScreenHoldUntil;
    g_EndScreenUserId[merc] = 0;

    g_RatingMenuUserId[merc] = userId + 1;
    bool other = RenownEndScreensHoldMap();
    g_RatingMenuUserId[merc] = userId;
    g_EndScreenRatingUntil[merc] = now - 0.1;
    bool late = RenownEndScreensHoldMap();
    // !rate, or the question of a merc who never closed an end screen.
    g_EndScreenRatingUntil[merc] = 0.0;
    bool unasked = RenownEndScreensHoldMap();

    // Near the end of the hold there is less than 15 seconds left.
    g_EndScreenRatingUntil[merc] = until;
    g_EndScreenHoldUntil = 0.0;
    SetConVarFloat(g_CvarEndScreenHold, 10.0);
    bool capped = RenownEndScreensHoldMap();
    float toldCapped = g_EndScreenHoldUntil;
    SetConVarFloat(g_CvarEndScreenHold, 0.0);
    bool past = RenownEndScreensHoldMap();
    SetConVarFloat(g_CvarEndScreenHold, 60.0);

    MenuHandler_RenownRating(null, MenuAction_Cancel, merc, MenuCancel_Exit);
    bool closed = RenownEndScreensHoldMap();
    g_RatingMenuUserId[merc] = userId;
    MenuHandler_RenownMissionRating(null, MenuAction_Cancel, merc, MenuCancel_Timeout);
    bool closedSecond = RenownEndScreensHoldMap();

    g_RatingMenuUserId[merc] = savedMenu;
    SetConVarFloat(g_CvarEndScreenHold, savedHold);
    ResetRenownEndScreen();

    AssertTrue("the rating gets 15 seconds", FloatAbs(until - now - RENOWN_RATING_HOLD) < 0.5);
    AssertFalse("a bot's rating holds nothing", bot);
    AssertTrue("an open rating menu holds the map", open);
    AssertTrue("chat is told when it lets go", FloatAbs(told - until) < 0.01);
    AssertTrue("and told again when the map can wait longer", FloatAbs(toldAgain - now - 60.0) < 0.01);
    AssertFalse("the menu of who had the slot before", other);
    AssertFalse("after 15 seconds the map goes", late);
    AssertFalse("a menu without a closed end screen holds nothing", unasked);
    AssertTrue("a menu late in the hold still holds", capped);
    AssertTrue("but never past it", FloatAbs(toldCapped - now - 10.0) < 0.01);
    AssertFalse("the hold runs out for ratings too", past);
    AssertFalse("a closed first question lets the map go", closed);
    AssertFalse("and so does a closed second one", closedSecond);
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
    TestRenownRatingHold(merc);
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
