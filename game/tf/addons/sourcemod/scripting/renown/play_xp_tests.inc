#if defined _RENOWN_PLAY_XP_TESTS_INCLUDED
    #endinput
#endif
#define _RENOWN_PLAY_XP_TESTS_INCLUDED

#if defined RENOWN_TESTS
// Self-tests for play_xp.inc: who counts as what, the carried parts of an XP,
// AFK time and the boosts, on a stand-in merc who is kicked at the end.

// The XP suites, called from tests.inc in one line.
void RunRenownXpTests()
{
    RunRenownTestSuite("xp share", RenownTest_XpShare);
    RunRenownTestSuite("xp share levels", RenownTest_XpShareLevels);
    RunRenownTestSuite("season start", RenownTest_SeasonStart);
    RunRenownTestSuite("play xp victims", RenownTest_PlayXpVictims);
    RunRenownTestSuite("play xp", RenownTest_PlayXp);
    RunRenownTestSuite("small credit packs", RenownTest_SmallCreditPacks);
    RunRenownTestSuite("contract boost", RenownTest_ContractBoost);
}

public void RenownTest_PlayXpVictims()
{
    // robot, giant, bot, enemy, idle
    AssertEq("a robot of the wave", GetRenownPlayXpVictim(true, false, true, true, false), RENOWN_PLAY_XP_ROBOT);
    AssertEq("a giant", GetRenownPlayXpVictim(true, true, true, true, false), RENOWN_PLAY_XP_GIANT);
    AssertEq("a robot does not have to move", GetRenownPlayXpVictim(true, false, true, true, true), RENOWN_PLAY_XP_ROBOT);
    AssertEq("a player on the other team", GetRenownPlayXpVictim(false, false, false, true, false), RENOWN_PLAY_XP_PLAYER);
    AssertEq("an AFK player pays nothing", GetRenownPlayXpVictim(false, false, false, true, true), RENOWN_PLAY_XP_NOBODY);
    AssertEq("nor does a teammate", GetRenownPlayXpVictim(false, false, false, false, false), RENOWN_PLAY_XP_NOBODY);
    AssertEq("a bot in a player's place is worth a robot", GetRenownPlayXpVictim(false, false, true, true, false), RENOWN_PLAY_XP_ROBOT);
    AssertEq("and nothing on the merc's own team", GetRenownPlayXpVictim(false, false, true, false, false), RENOWN_PLAY_XP_NOBODY);
}

static int GetRenownPlayXpDueMilli(int client)
{
    return RoundToNearest(g_PlayXp[client].due * 1000.0);
}

// What a lump of raw XP is worth to the merc now, with the server's boosts
// that are on during the test. `bank`: the 2x bank is open. The lump is the
// merc's first since SetRenownPlayXpTestMerc, so no part of an XP waits.
static int GetRenownPlayXpTestWorth(int client, int xp, bool bank)
{
    g_RenownPlaylistBonusParts[client] = 0;
    int worth = xp + GetRenownPlaylistXpBonus(client, xp) + GetRenownBirthdayBonus(client, xp) + GetRenownDutyBonus(client, xp);
    return bank ? worth + xp : worth;
}

static void SetRenownPlayXpTestMerc(int client, bool bank)
{
    SetCookieInt(client, g_CookieCareerXp, 1000);
    SetCookieInt(client, g_CookieSeasonXp, 1000);
    // This week's bank first, or the next XP would open a new week.
    EnsureWeeklyBoostPeriod(client);
    SetCookieInt(client, g_CookieWeeklyBoostUnlocked, bank ? 1 : 0);
    g_WeeklyBoostConsumed[client] = 0;
    ResetRenownXpNotice(client);
}

static int GetRenownPlayXpTestGain(int client)
{
    return GetCookieInt(client, g_CookieCareerXp) - 1000;
}

public void RenownTest_PlayXp()
{
    // The defaults of #156, whatever the server's config says.
    float saved[RENOWN_PLAY_XP_CVARS];
    for (int i = 0; i < RENOWN_PLAY_XP_CVARS; i++)
    {
        saved[i] = g_CvarPlayXp[i].FloatValue;
        g_CvarPlayXp[i].RestoreDefault();
    }
    int merc = CreateRenownExpTestMerc("Play XP");
    AssertTrue("a stand-in merc", merc > 0);
    if (merc > 0)
    {
        TestRenownPlayXpFractions(merc);
        TestRenownPlayXpGiantsAndPlayers(merc);
        TestRenownPlayXpTime(merc);
        TestRenownPlayXpBoosts(merc);
        // At once: a plain kick keeps the slot until the next frame, and the
        // suites after this one need it.
        ClearRenownSession(merc);
        KickClientEx(merc, "Renown test");
    }
    for (int i = 0; i < RENOWN_PLAY_XP_CVARS; i++)
    {
        g_CvarPlayXp[i].SetFloat(saved[i]);
    }
}

static void TestRenownPlayXpFractions(int merc)
{
    SetRenownPlayXpTestMerc(merc, false);
    AddRenownPlayXpKill(merc, RENOWN_PLAY_XP_ROBOT, false);
    AssertEq("a robot is 0.325 XP", GetRenownPlayXpDueMilli(merc), 325);
    AddRenownPlayXpKill(merc, RENOWN_PLAY_XP_ROBOT, true);
    AddRenownPlayXpKill(merc, RENOWN_PLAY_XP_ROBOT, true);
    AssertEq("two assists are one kill", GetRenownPlayXpDueMilli(merc), 650);
    PayRenownPlayXp(merc);
    AssertEq("a part of an XP pays nothing yet", GetRenownPlayXpTestGain(merc), 0);
    AssertEq("and is not lost", GetRenownPlayXpDueMilli(merc), 650);

    // 40 robots are 13 XP, under the lump: they wait for the run's end.
    SetRenownPlayXpTestMerc(merc, false);
    for (int i = 0; i < 40; i++)
    {
        AddRenownPlayXpKill(merc, RENOWN_PLAY_XP_ROBOT, false);
    }
    AssertEq("40 robots wait", GetRenownPlayXpTestGain(merc), 0);
    PayRenownPlayXp(merc);
    AssertEq("40 robots are 13 XP", GetRenownPlayXpTestGain(merc), GetRenownPlayXpTestWorth(merc, 13, false));
    AssertEq("with nothing over", GetRenownPlayXpDueMilli(merc), 0);

    // 47 robots are 15.275 XP: the lump of 15 is paid by itself.
    SetRenownPlayXpTestMerc(merc, false);
    for (int i = 0; i < 47; i++)
    {
        AddRenownPlayXpKill(merc, RENOWN_PLAY_XP_ROBOT, false);
    }
    AssertEq("the lump is paid", GetRenownPlayXpTestGain(merc), GetRenownPlayXpTestWorth(merc, 15, false));
    AssertEq("the rest is carried", GetRenownPlayXpDueMilli(merc), 275);
    AssertEq("the log counts it before boosts", g_PlayXp[merc].paid, 15);
}

static void TestRenownPlayXpGiantsAndPlayers(int merc)
{
    SetRenownPlayXpTestMerc(merc, false);
    AddRenownPlayXpKill(merc, RENOWN_PLAY_XP_GIANT, false);
    AssertEq("a giant is 15 XP at once", GetRenownPlayXpTestGain(merc), GetRenownPlayXpTestWorth(merc, 15, false));
    AddRenownPlayXpKill(merc, RENOWN_PLAY_XP_GIANT, true);
    AssertEq("an assist on one is 3", GetRenownPlayXpDueMilli(merc), 3000);

    SetRenownPlayXpTestMerc(merc, false);
    AddRenownPlayXpKill(merc, RENOWN_PLAY_XP_PLAYER, false);
    AssertEq("a player is 30 XP", GetRenownPlayXpTestGain(merc), GetRenownPlayXpTestWorth(merc, 30, false));
    SetRenownPlayXpTestMerc(merc, false);
    AddRenownPlayXpKill(merc, RENOWN_PLAY_XP_PLAYER, true);
    AssertEq("an assist on one is 15", GetRenownPlayXpTestGain(merc), GetRenownPlayXpTestWorth(merc, 15, false));

    SetRenownPlayXpTestMerc(merc, false);
    AddRenownPlayXpKill(merc, RENOWN_PLAY_XP_NOBODY, false);
    AssertEq("an AFK player is nothing", GetRenownPlayXpDueMilli(merc), 0);
    AddRenownPlayXpKill(0, RENOWN_PLAY_XP_PLAYER, false);
    AssertEq("and the world earns nothing", GetRenownPlayXpDueMilli(0), 0);
}

static void TestRenownPlayXpTime(int merc)
{
    // 30 seconds are 8.5 XP, and 1.7 for a merc who is AFK.
    SetRenownPlayXpTestMerc(merc, false);
    AddRenownPlayXpTime(merc, 30, false);
    AssertEq("30 seconds of play", GetRenownPlayXpDueMilli(merc), 8500);
    SetRenownPlayXpTestMerc(merc, false);
    AddRenownPlayXpTime(merc, 30, true);
    AssertEq("30 seconds AFK are a fifth", GetRenownPlayXpDueMilli(merc), 1700);
    AssertEq("and are in the log line", g_PlayXp[merc].awaySeconds, 30);

    // Second by second, 5 minutes are 85 XP with no drift.
    SetRenownPlayXpTestMerc(merc, false);
    for (int second = 0; second < 300; second++)
    {
        AddRenownPlayXpTime(merc, 1, false);
    }
    PayRenownPlayXp(merc);
    AssertEq("5 minutes are 85 XP", g_PlayXp[merc].paid, 85);
}

static void TestRenownPlayXpBoosts(int merc)
{
    // The bank doubles the lump once, and only the raw XP uses it up.
    SetRenownPlayXpTestMerc(merc, true);
    AddRenownPlayXpKill(merc, RENOWN_PLAY_XP_GIANT, false);
    AssertEq("the 2x bank counts once", GetRenownPlayXpTestGain(merc), GetRenownPlayXpTestWorth(merc, 15, true));
    AssertEq("and 15 XP of it are used", g_WeeklyBoostConsumed[merc], 15);
    // The log line and the carried part know nothing of boosts.
    AssertEq("paid before boosts", g_PlayXp[merc].paid, 15);
    AssertEq("nothing left over", GetRenownPlayXpDueMilli(merc), 0);
}

// The XP `packs` pickups of 5 credits by a teammate pay the merc (#874).
static int PayRenownTestSupport(int merc, int packs)
{
    SetRenownPlayXpTestMerc(merc, false);
    for (int pack = 0; pack < packs; pack++)
    {
        AddTeamSupportXp(merc, 5);
    }
    return GetRenownPlayXpTestGain(merc);
}

public void RenownTest_SmallCreditPacks()
{
    int merc = CreateRenownExpTestMerc("Small Packs");
    AssertTrue("a stand-in merc", merc > 0);
    float saved = g_RenownPlaylistXpMultiplier;
    g_RenownPlaylistXpMultiplier = 1.0;
    int support = PayRenownTestSupport(merc, 20);
    int odd = PayRenownTestSupport(merc, 3);
    AddTeamSupportXp(merc, 5);
    int nextPack = GetRenownPlayXpTestGain(merc);
    PayRenownTestSupport(merc, 1);
    // What a new merc in the slot starts with.
    ResetRenownXpNotice(merc);
    AddTeamSupportXp(merc, 5);
    int newMerc = GetRenownPlayXpTestGain(merc);

    g_RenownPlaylistXpMultiplier = 1.25;
    int boostedSupport = PayRenownTestSupport(merc, 16);
    ResetRenownXpNotice(merc);
    int bonus = 0;
    for (int pack = 0; pack < 4; pack++)
    {
        bonus += GetRenownPlaylistXpBonus(merc, 5);
    }
    g_RenownPlaylistXpMultiplier = 0.5;
    ResetRenownXpNotice(merc);
    int less = GetRenownPlaylistXpBonus(merc, 5) + GetRenownPlaylistXpBonus(merc, 5);
    g_RenownPlaylistXpMultiplier = saved;
    ResetRenownXpNotice(merc);
    ClearRenownSession(merc);
    KickClientEx(merc, "Renown test");

    AssertEq("20 packs of 5 credits are 10 XP", support, 10);
    AssertEq("3 packs are 1 XP so far", odd, 1);
    AssertEq("and the fourth pays the rest", nextPack, 2);
    AssertEq("a new merc gets no part of the last one", newMerc, 0);
    AssertEq("1.25x: 16 packs are 10 XP", boostedSupport, 10);
    AssertEq("1.25x: 20 credits in 4 packs add 5 XP", bonus, 5);
    AssertEq("0.5x: 10 credits in 2 packs take 5 off", less, -5);
}
#endif
