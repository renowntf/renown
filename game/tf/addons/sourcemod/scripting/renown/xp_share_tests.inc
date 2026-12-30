#if defined _RENOWN_XP_SHARE_TESTS_INCLUDED
    #endinput
#endif
#define _RENOWN_XP_SHARE_TESTS_INCLUDED

#if defined RENOWN_TESTS
// Self-test for xp_share.inc on a stand-in merc, who is kicked at the end.

// The stand-in merc a test treats as one who just joined and has no team.
// Declared here because modes_names.inc, which reads it, is included later.
int g_RenownTestNoTeamMerc;

static void SetRenownXpShareTestMerc(int client, int careerXp, int seasonXp, int seasonNumber)
{
    SetCookieInt(client, g_CookieCareerXp, careerXp);
    SetCookieInt(client, g_CookieSeasonXp, seasonXp);
    SetCookieInt(client, g_CookieSeasonNumber, seasonNumber);
    // No bar grants waiting from the step before.
    ResetRenownBarsClient(client);
    ResetRenownSeasonOvertimeXp(client);
    SetRenownXpShare(client, 0, 0, seasonNumber);
}

public void RenownTest_XpShare()
{
    int merc = CreateRenownExpTestMerc("Share");
    AssertTrue("a stand-in merc", merc > 0);
    if (merc <= 0)
    {
        return;
    }

    // 1,000 XP here is level 2, with 4,000 more from elsewhere level 7.
    SetRenownXpShareTestMerc(merc, 1000, 1000, 3);
    AssertEq("no share: the level of this server's XP", GetCareerLevel(merc), 2);
    RenownOwnXp before;
    GetRenownOwnXpFigures(merc, before);
    SetRenownXpShare(merc, 4000, 2000, 3);
    AssertEq("career XP is own plus share", GetRenownCareerXp(merc), 5000);
    AssertEq("and so is the career level", GetCareerLevel(merc), 7);
    AssertEq("season XP is own plus share", GetRenownSeasonXp(merc), 3000);
    AssertEq("and so is the season level", GetSeasonLevel(merc), 5);
    AssertEq("keeping a share queues no bars by itself", CountRenownBarGrants(merc), 0);

    // What the API gets is this server's own count, with its own levels.
    RenownOwnXp own;
    GetRenownOwnXpFigures(merc, own);
    AssertEq("the payload's career XP has no share", own.career, 1000);
    AssertEq("nor its career level", own.careerLevel, 2);
    AssertEq("the career rank is as before", own.careerRank, before.careerRank);
    AssertEq("the career tier is as before", own.careerTier, before.careerTier);
    AssertEq("the payload's season XP has no share", own.season, 1000);
    AssertEq("nor its season level", own.seasonLevel, 2);
    AssertEq("the season tier is as before", own.seasonTier, before.seasonTier);

    // A broken or missing field keeps what is there.
    SetRenownXpShare(merc, -1, -5, 3);
    AssertEq("a negative career share is ignored", GetRenownCareerXp(merc), 5000);
    AssertEq("a negative season share is ignored", GetRenownSeasonXp(merc), 3000);
    SetRenownXpShare(merc, 4000, 9000, -1);
    AssertEq("season XP without its season is ignored", GetRenownSeasonXp(merc), 3000);
    SetRenownXpShare(merc, 2147483647, 2147483647, 3);
    AssertEq("a huge career share is held at the cap", GetCookieInt(merc, g_CookieCareerXpShare), RENOWN_XP_SHARE_CAP);
    AssertTrue("and the total never turns over", GetRenownCareerXp(merc) > 0);
    AssertEq("the season stops at level 100", GetRenownSeasonXp(merc), GetCasualXpRequiredForLevel(100));
    AssertEq("season level 100", GetSeasonLevel(merc), 100);

    // 100 XP from 1,000 to 1,100 is no level-up alone, but the total goes
    // from 5,200 to 5,300, past level 8 at 5,250. Season: 1,000 + 1,200 = 2,200
    // to 2,300, past level 4 at 2,250. One bar grant for each.
    SetRenownXpShareTestMerc(merc, 1000, 1000, 3);
    SetRenownXpShare(merc, 4200, 1200, 3);
    GrantRenownXp(merc, 100);
    AssertEq("XP earned here goes to this server's count", GetCookieInt(merc, g_CookieCareerXp), 1100);
    AssertEq("the share stays as it was", GetCookieInt(merc, g_CookieCareerXpShare), 4200);
    AssertEq("a level-up is judged on the total", CountRenownBarGrants(merc), 2);
    AssertEq("the career grant comes first", view_as<int>(g_RenownBarGrantKinds[merc][0]), view_as<int>(BarGrant_CareerLevel));
    AssertEq("for career level 8", g_RenownBarGrantLevels[merc][0], 8);
    AssertEq("then the season grant", view_as<int>(g_RenownBarGrantKinds[merc][1]), view_as<int>(BarGrant_SeasonLevel));
    AssertEq("for season level 4", g_RenownBarGrantLevels[merc][1], 4);

    // 500 XP from 1,000 to 1,500 is level 3 alone. With the share it is
    // 1,100 to 1,600 in the season (level 2 to 3) and 1,700 to 2,200 in the
    // career (level 3 both times): the season pays, the career does not.
    SetRenownXpShareTestMerc(merc, 1000, 1000, 3);
    SetRenownXpShare(merc, 700, 100, 3);
    GrantRenownXp(merc, 500);
    AssertEq("no career level-up that another server paid", CountRenownBarGrants(merc), 1);
    AssertEq("only the season grant", view_as<int>(g_RenownBarGrantKinds[merc][0]), view_as<int>(BarGrant_SeasonLevel));
    AssertEq("for season level 3", g_RenownBarGrantLevels[merc][0], 3);

    // The season changes: its share is gone, the career share stays.
    SetRenownXpShareTestMerc(merc, 1000, 1000, 3);
    SetRenownXpShare(merc, 4000, 2000, 3);
    SetCookieInt(merc, g_CookieSeasonXp, 0);
    SetCookieInt(merc, g_CookieSeasonNumber, 4);
    AssertEq("a new season starts without the old share", GetRenownSeasonXp(merc), 0);
    AssertEq("the career keeps its share", GetRenownCareerXp(merc), 5000);
    SetRenownXpShare(merc, 4000, 800, 4);
    AssertEq("the new season's share counts", GetRenownSeasonXp(merc), 800);
    // A share for a season this server is not in yet waits for it.
    SetRenownXpShare(merc, 4000, 900, 5);
    AssertEq("next season's share waits", GetRenownSeasonXp(merc), 0);

    KickRenownExpTestMerc(merc);
}

// The levels a share crosses are asked for once (#473).
public void RenownTest_XpShareLevels()
{
    int merc = CreateRenownExpTestMerc("Share Levels");
    AssertTrue("a stand-in merc", merc > 0);
    if (merc <= 0)
    {
        return;
    }

    // 1,000 XP here is level 2, with 1,000 more from elsewhere level 3. The
    // other server may have seen only its own 1,000 and never asked for it.
    SetRenownXpShareTestMerc(merc, 1000, 0, 3);
    AssertEq("one career level crossed is one grant", TakeRenownXpShare(merc, 1000, 0, 3), 1);
    AssertEq("a career grant", view_as<int>(g_RenownBarGrantKinds[merc][0]), view_as<int>(BarGrant_CareerLevel));
    AssertEq("for career level 3", g_RenownBarGrantLevels[merc][0], 3);
    AssertEq("the same share again asks for nothing", TakeRenownXpShare(merc, 1000, 0, 3), 0);
    AssertEq("a broken share asks for nothing", TakeRenownXpShare(merc, -1, -1, -1), 0);
    AssertEq("one grant waits", CountRenownBarGrants(merc), 1);

    SetRenownXpShareTestMerc(merc, 0, 1000, 3);
    AssertEq("season levels 3 to 5 are three grants", TakeRenownXpShare(merc, 0, 2000, 3), 3);
    AssertEq("a season grant", view_as<int>(g_RenownBarGrantKinds[merc][0]), view_as<int>(BarGrant_SeasonLevel));
    AssertEq("from season level 3", g_RenownBarGrantLevels[merc][0], 3);
    AssertEq("to season level 5", g_RenownBarGrantLevels[merc][2], 5);
    AssertEq("a share of another season asks for nothing", TakeRenownXpShare(merc, 0, 9000, 4), 0);

    // A first visit: from level 1 to level 41 in one step.
    SetRenownXpShareTestMerc(merc, 0, 0, 3);
    AssertEq("a first visit asks for the highest levels only", TakeRenownXpShare(merc, GetCasualXpRequiredForLevel(41), 0, 3), RENOWN_BAR_GRANT_MAX);
    AssertEq("up to the level they have", g_RenownBarGrantLevels[merc][RENOWN_BAR_GRANT_MAX - 1], GetCareerRank(merc));

    SetRenownXpShareTestMerc(merc, 0, 0, 0);
    DropRenownExpTestMerc(merc);
}

// Season XP starts over once, as the merc joins, before they have a team,
// and a number that was never saved is the first season (#458).
public void RenownTest_SeasonStart()
{
    int merc = CreateRenownExpTestMerc("Season");
    AssertTrue("a stand-in merc", merc > 0);
    if (merc <= 0)
    {
        return;
    }
    bool savedKnown = g_RenownSeasonKnown;
    int savedNumber = g_RenownSeasonNumber;
    g_RenownSeasonKnown = true;
    g_RenownTestNoTeamMerc = merc;
    bool noTeam = !IsRenownPlayer(merc) && IsRenownMercInServer(merc);

    // Season 1, the number never saved.
    SetRenownXpShareTestMerc(merc, 5000, 3000, 0);
    SetRenownXpShare(merc, 0, 1000, 1);
    int unsavedXp = GetRenownSeasonXp(merc);
    g_RenownSeasonNumber = 1;
    EnsureRenownPlayerSeason(merc);
    int firstNumber = GetCookieInt(merc, g_CookieSeasonNumber);
    int firstXp = GetCookieInt(merc, g_CookieSeasonXp);

    // Season 2 from season 1, then once more after some play.
    g_RenownSeasonNumber = 2;
    EnsureRenownPlayerSeason(merc);
    int secondNumber = GetCookieInt(merc, g_CookieSeasonNumber);
    int secondXp = GetRenownSeasonXp(merc);
    SetCookieInt(merc, g_CookieSeasonXp, 800);
    EnsureRenownPlayerSeason(merc);
    int playedXp = GetCookieInt(merc, g_CookieSeasonXp);

    // Season 2, the number never saved.
    SetRenownXpShareTestMerc(merc, 5000, 3000, 0);
    EnsureRenownPlayerSeason(merc);
    int lateXp = GetCookieInt(merc, g_CookieSeasonXp);
    int careerXp = GetCookieInt(merc, g_CookieCareerXp);

    // Everything back first: a failed check ends the suite.
    SetRenownXpShareTestMerc(merc, 0, 0, 0);
    g_RenownTestNoTeamMerc = 0;
    g_RenownSeasonKnown = savedKnown;
    g_RenownSeasonNumber = savedNumber;
    DropRenownExpTestMerc(merc);

    AssertTrue("the merc is here and has no team", noTeam);
    AssertEq("a number never saved counts season 1's share", unsavedXp, 4000);
    AssertEq("season 1: the number is saved at the join", firstNumber, 1);
    AssertEq("season 1: their season XP stays", firstXp, 3000);
    AssertEq("season 2: the number is saved at the join", secondNumber, 2);
    AssertEq("season 2: season XP starts at 0", secondXp, 0);
    AssertEq("season 2: it starts over once", playedXp, 800);
    AssertEq("season 2: XP with no number is season 1's", lateXp, 0);
    AssertEq("career XP stays", careerXp, 5000);
}
#endif
