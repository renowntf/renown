#if defined _RENOWN_TESTS_PROGRESS_INCLUDED
    #endinput
#endif
#define _RENOWN_TESTS_PROGRESS_INCLUDED

// Unit tests: UTC dates, boosts, birthdays, levels and contracts.
// Included from tests.inc.

// ---------------------------------------------------------------- birthdays

void ExpectUtcMonthDay(int unixTime, int month, int day)
{
    int gotMonth, gotDay;
    RenownUtcMonthDay(unixTime, gotMonth, gotDay);
    char text[64];
    FormatEx(text, sizeof(text), "month of %d", unixTime);
    AssertEq(text, gotMonth, month);
    FormatEx(text, sizeof(text), "day of %d", unixTime);
    AssertEq(text, gotDay, day);
}

public void RenownTest_UtcDates()
{
    ExpectUtcMonthDay(0, 1, 1);
    ExpectUtcMonthDay(86399, 1, 1);
    ExpectUtcMonthDay(86400, 1, 2);
}

// Fixture keys are Unix times, values "month-day" from JavaScript's own UTC
// calendar: leap days, month ends, Team Fortress's birthday, 2038.
public void RenownTest_UtcDateParity()
{
    RequireRenownTestFixture("utc_dates");
    AssertTrue("utc_dates has entries", g_RenownTestFixtures.GotoFirstSubKey(false));
    int count = 0;
    do
    {
        char key[16];
        char value[16];
        g_RenownTestFixtures.GetSectionName(key, sizeof(key));
        g_RenownTestFixtures.GetString(NULL_STRING, value, sizeof(value));
        char parts[2][8];
        AssertEq("a month-day value", ExplodeString(value, "-", parts, sizeof(parts), sizeof(parts[])), 2);
        ExpectUtcMonthDay(StringToInt(key), StringToInt(parts[0]), StringToInt(parts[1]));
        count++;
    }
    while (g_RenownTestFixtures.GotoNextKey(false));
    AssertTrue("at least 20 dates checked", count >= 20);
}

public void RenownTest_DutyBoost()
{
    int savedDuty = g_RenownDutyBoostUntil[1];
    int savedBirthday = g_RenownBirthdayBoostUntil[1];
    g_RenownBirthdayBoostUntil[1] = 0;
    g_RenownDutyBoostUntil[1] = GetTime() + 600;
    int boosted = GetRenownDutyBonus(1, 50);
    int noCredits = GetRenownDutyBonus(1, 0);
    int world = GetRenownDutyBonus(0, 50);
    g_RenownBirthdayBoostUntil[1] = GetTime() + 600;
    int withBirthday = GetRenownDutyBonus(1, 50);
    int birthdayStill = GetRenownBirthdayBonus(1, 50);
    g_RenownBirthdayBoostUntil[1] = 0;
    g_RenownDutyBoostUntil[1] = GetTime() - 1;
    int expired = GetRenownDutyBonus(1, 50);
    g_RenownDutyBoostUntil[1] = savedDuty;
    g_RenownBirthdayBoostUntil[1] = savedBirthday;

    AssertEq("duty boost doubles: 50 credits add 50 XP", boosted, 50);
    AssertEq("no credits, no duty bonus", noCredits, 0);
    AssertEq("the world gets no duty bonus", world, 0);
    AssertEq("no duty bonus while the Birthday Boost runs", withBirthday, 0);
    AssertEq("the Birthday Boost still doubles", birthdayStill, 50);
    AssertEq("an ended duty boost adds nothing", expired, 0);
}

public void RenownTest_SquadBanner()
{
    bool savedActive = g_RunActive;
    char savedRun[64];
    strcopy(savedRun, sizeof(savedRun), g_RunId);
    char savedBanner[64];
    strcopy(savedBanner, sizeof(savedBanner), g_RenownBannerRunId);
    char savedOwner[sizeof(g_RenownBannerSteamId)], savedRaised[sizeof(g_RenownBannerRaisedRun)];
    strcopy(savedOwner, sizeof(savedOwner), g_RenownBannerSteamId);
    strcopy(savedRaised, sizeof(savedRaised), g_RenownBannerRaisedRun);
    int savedRemainders[MAXPLAYERS + 1];
    savedRemainders = g_RenownBannerRemainder;
    int savedDuty = g_RenownDutyBoostUntil[1];
    g_RenownDutyBoostUntil[1] = 0;
    g_RenownBannerRemainder[1] = 0;

    g_RunActive = true;
    strcopy(g_RunId, sizeof(g_RunId), "test_map-1");
    strcopy(g_RenownBannerRunId, sizeof(g_RenownBannerRunId), "test_map-1");
    int hundred = GetRenownSquadBannerBonus(1, 100);
    // Five pickups of 5 credits: 2.5 XP owed, paid as it adds up.
    int small = 0;
    for (int pickup = 0; pickup < 5; pickup++)
    {
        small += GetRenownSquadBannerBonus(1, 5);
    }
    int world = GetRenownSquadBannerBonus(0, 100);
    int viaDuty = GetRenownDutyBonus(1, 100);
    strcopy(g_RunId, sizeof(g_RunId), "test_map-2");
    int nextRun = GetRenownSquadBannerBonus(1, 100);
    g_RunActive = false;
    strcopy(g_RunId, sizeof(g_RunId), "test_map-1");
    int noRun = GetRenownSquadBannerBonus(1, 100);

    // One goes up, the mission starts over, and the next one starts.
    char run[64];
    g_RenownBannerRunId[0] = '\0';
    bool noMission = CanRenownSquadBannerFly();
    g_RunActive = true;
    bool free = CanRenownSquadBannerFly();
    PutUpRenownSquadBanner("steam-a");
    bool taken = !CanRenownSquadBannerFly();
    strcopy(g_RunId, sizeof(g_RunId), "test_map-2");
    OnRenownDutyRunRestarted(true);
    bool stillTaken = !CanRenownSquadBannerFly();
    bool owner = GetRenownRaisedBanner("steam-a", run, sizeof(run)) && StrEqual(run, "test_map-1");
    bool mate = GetRenownRaisedBanner("steam-b", run, sizeof(run));
    strcopy(g_RunId, sizeof(g_RunId), "test_map-3");
    OnRenownDutyRunStarted();
    bool freeAgain = CanRenownSquadBannerFly();
    bool stillSaid = GetRenownRaisedBanner("steam-a", run, sizeof(run)) && StrEqual(run, "test_map-1");

    g_RenownBannerRemainder = savedRemainders;
    strcopy(g_RenownBannerSteamId, sizeof(g_RenownBannerSteamId), savedOwner);
    strcopy(g_RenownBannerRaisedRun, sizeof(g_RenownBannerRaisedRun), savedRaised);
    g_RunActive = savedActive;
    strcopy(g_RunId, sizeof(g_RunId), savedRun);
    strcopy(g_RenownBannerRunId, sizeof(g_RenownBannerRunId), savedBanner);
    g_RenownDutyBoostUntil[1] = savedDuty;

    AssertEq("a banner adds 10%: 100 credits add 10 XP", hundred, 10);
    AssertEq("small pickups add up: 25 credits add 2 XP so far", small, 2);
    AssertEq("the world gets no banner XP", world, 0);
    AssertEq("the banner is part of the daily duty bonus", viaDuty, 10);
    AssertEq("the banner is gone in the next run", nextRun, 0);
    AssertEq("no banner XP outside a run", noRun, 0);
    AssertFalse("no banner goes up between missions", noMission);
    AssertTrue("one can go up in a mission", free);
    AssertTrue("a second one cannot", taken);
    AssertTrue("nor after the mission started over", stillTaken);
    AssertTrue("its merc's syncs name the run it went up in", owner);
    AssertFalse("a squadmate's do not", mate);
    AssertTrue("the next mission can have one", freeAgain);
    AssertTrue("and the last one is still named", stillSaid);
}

public void RenownTest_PlayedSeconds()
{
    float saved = g_LastTimeSample;
    g_LastTimeSample = 0.0;
    int first = TakeRenownPlayedSeconds(3000.0, true);
    int half = TakeRenownPlayedSeconds(3000.5, true);
    int two = TakeRenownPlayedSeconds(3002.25, true);
    // The next map: its game time starts again.
    int nextMap = TakeRenownPlayedSeconds(5.0, true);
    int onNextMap = TakeRenownPlayedSeconds(8.0, true);
    // Ten minutes without a run, then a new one on the same map.
    int noRun = TakeRenownPlayedSeconds(9.0, false);
    int newRun = TakeRenownPlayedSeconds(609.0, true);
    int inNewRun = TakeRenownPlayedSeconds(610.0, true);
    g_LastTimeSample = saved;

    AssertEq("the first look only notes the time", first, 0);
    AssertEq("half a second waits for the next look", half, 0);
    AssertEq("two seconds of a run", two, 2);
    AssertEq("a new map starts the count again", nextMap, 0);
    AssertEq("the new map counts at once", onNextMap, 3);
    AssertEq("nothing counts without a run", noRun, 0);
    AssertEq("the time between two runs is not played", newRun, 0);
    AssertEq("the new run counts", inNewRun, 1);
}

public void RenownTest_BirthdayBoost()
{
    int saved = g_RenownBirthdayBoostUntil[1];
    g_RenownBirthdayBoostUntil[1] = GetTime() + 600;
    int boosted = GetRenownBirthdayBonus(1, 50);
    int noCredits = GetRenownBirthdayBonus(1, 0);
    int negative = GetRenownBirthdayBonus(1, -5);
    int world = GetRenownBirthdayBonus(0, 50);
    int outside = GetRenownBirthdayBonus(MaxClients + 1, 50);
    g_RenownBirthdayBoostUntil[1] = GetTime() - 1;
    int expired = GetRenownBirthdayBonus(1, 50);
    g_RenownBirthdayBoostUntil[1] = saved;

    AssertEq("boost doubles: 50 credits add 50 XP", boosted, 50);
    AssertEq("no credits, no bonus", noCredits, 0);
    AssertEq("negative credits, no bonus", negative, 0);
    AssertEq("client 0 gets nothing", world, 0);
    AssertEq("a client past MaxClients gets nothing", outside, 0);
    AssertEq("an expired boost gives nothing", expired, 0);
}

#if defined _ripext_included_
// The XP a 300 XP contract pays the merc with these boosts (#875).
static int PayRenownTestContract(int merc, bool birthday, bool duty)
{
    g_RenownBirthdayBoostUntil[merc] = birthday ? GetTime() + 600 : 0;
    g_RenownDutyBoostUntil[merc] = duty ? GetTime() + 600 : 0;
    SetCookieInt(merc, g_CookieCareerXp, 0);
    SetCookieInt(merc, g_CookieSeasonXp, 0);
    PayRenownContract(merc, "", "Test contract", 300, 0);
    return GetCookieInt(merc, g_CookieCareerXp);
}
#endif

public void RenownTest_ContractBoost()
{
    int merc = CreateRenownExpTestMerc("Contract");
    AssertTrue("a stand-in merc", merc > 0);
    bool savedActive = g_RunActive;
    char savedRun[64], savedBanner[64];
    strcopy(savedRun, sizeof(savedRun), g_RunId);
    strcopy(savedBanner, sizeof(savedBanner), g_RenownBannerRunId);
    float savedMultiplier = g_RenownPlaylistXpMultiplier;
    // A Squad Banner flies and the playlist pays 1.5x: not on contracts.
    g_RunActive = true;
    strcopy(g_RunId, sizeof(g_RunId), "test_map-1");
    strcopy(g_RenownBannerRunId, sizeof(g_RenownBannerRunId), "test_map-1");
    g_RenownPlaylistXpMultiplier = 1.5;

    char none[32], birthday[32], duty[32], both[32];
    g_RenownBirthdayBoostUntil[merc] = 0;
    g_RenownDutyBoostUntil[merc] = 0;
    int noneBonus = GetRenownContractBoost(merc, 300, none, sizeof(none));
    g_RenownDutyBoostUntil[merc] = GetTime() + 600;
    int dutyBonus = GetRenownContractBoost(merc, 300, duty, sizeof(duty));
    g_RenownBirthdayBoostUntil[merc] = GetTime() + 600;
    int bothBonus = GetRenownContractBoost(merc, 300, both, sizeof(both));
    g_RenownDutyBoostUntil[merc] = 0;
    int birthdayBonus = GetRenownContractBoost(merc, 300, birthday, sizeof(birthday));
#if defined _ripext_included_
    int plainPay = PayRenownTestContract(merc, false, false);
    int dutyPay = PayRenownTestContract(merc, false, true);
    int birthdayPay = PayRenownTestContract(merc, true, false);
    int bothPay = PayRenownTestContract(merc, true, true);
#endif

    g_RenownBirthdayBoostUntil[merc] = 0;
    g_RenownDutyBoostUntil[merc] = 0;
    g_RunActive = savedActive;
    strcopy(g_RunId, sizeof(g_RunId), savedRun);
    strcopy(g_RenownBannerRunId, sizeof(g_RenownBannerRunId), savedBanner);
    g_RenownPlaylistXpMultiplier = savedMultiplier;
    ClearRenownSession(merc);
    KickClientEx(merc, "Renown test");

    AssertEq("no boost adds nothing, banner or not", noneBonus, 0);
    AssertStrEq("and has no words", none, "");
    AssertEq("daily duty doubles a contract", dutyBonus, 300);
    AssertStrEq("and is named", duty, " (2x XP, daily duty)");
    AssertEq("so does the Birthday Boost", birthdayBonus, 300);
    AssertStrEq("and is named too", birthday, " (2x XP, Birthday Boost)");
    AssertEq("both together double once", bothBonus, 300);
    AssertStrEq("and one is named", both, " (2x XP, Birthday Boost)");
#if defined _ripext_included_
    AssertEq("a contract of 300 pays 300", plainPay, 300);
    AssertEq("600 with daily duty", dutyPay, 600);
    AssertEq("600 with the Birthday Boost", birthdayPay, 600);
    AssertEq("600 with both", bothPay, 600);
#endif
}

// OnClientPutInServer runs again on every map: these lines must not come back.
public void RenownTest_ToldOncePerConnection()
{
    int savedWeek = g_RenownBirthdayWeekToldUserId[1];
    int savedBoost = g_RenownBirthdayBoostUntil[1];
    int savedUnread = g_RenownUnreadToldUserId[0];
    g_RenownBirthdayWeekToldUserId[1] = 42;
    g_RenownBirthdayBoostUntil[1] = GetTime() + 600;
    g_RenownUnreadToldUserId[0] = 42;
    ResetRenownBirthdayClient(1);
    ResetRenownNotificationsClient(0);
    int week = g_RenownBirthdayWeekToldUserId[1];
    int boost = g_RenownBirthdayBoostUntil[1];
    int unread = g_RenownUnreadToldUserId[0];
    g_RenownBirthdayWeekToldUserId[1] = savedWeek;
    g_RenownBirthdayBoostUntil[1] = savedBoost;
    g_RenownUnreadToldUserId[0] = savedUnread;

    AssertEq("a new map keeps who heard of the birthday week", week, 42);
    AssertEq("a new map waits for the boost again", boost, 0);
    AssertEq("a new map keeps who heard the unread count", unread, 42);
}

// Switching the mode must turn tf_birthday on and put the old value back.
public void RenownTest_TfBirthdayParty()
{
    AssertTrue("renown_tf_birthday exists", g_CvarRenownTfBirthday != null);
    ConVar birthday = FindConVar("tf_birthday");
    AssertTrue("tf_birthday exists", birthday != null);

    int savedMode = g_CvarRenownTfBirthday.IntValue;
    int original = birthday.IntValue;

    g_CvarRenownTfBirthday.SetInt(1);
    bool onParty = IsRenownTfBirthdayParty();
    int onValue = birthday.IntValue;
    g_CvarRenownTfBirthday.SetInt(0);
    bool offParty = IsRenownTfBirthdayParty();
    int offValue = birthday.IntValue;
    g_CvarRenownTfBirthday.SetInt(savedMode);

    AssertTrue("mode 1 is a party", onParty);
    AssertEq("mode 1 sets tf_birthday 1", onValue, 1);
    AssertFalse("mode 0 is no party", offParty);
    AssertEq("mode 0 puts tf_birthday back", offValue, original);
}

// ---------------------------------------------------------------- levels

public void RenownTest_CasualLevels()
{
    AssertEq("step to level 2", GetCasualXpStepForLevel(2), 750);
    AssertEq("step to level 26", GetCasualXpStepForLevel(26), 750);
    AssertEq("step to level 27", GetCasualXpStepForLevel(27), 1250);
    AssertEq("step to level 150", GetCasualXpStepForLevel(150), 7000);
    AssertEq("XP for level 0", GetCasualXpRequiredForLevel(0), 0);
    AssertEq("XP for level 1", GetCasualXpRequiredForLevel(1), 0);
    AssertEq("XP for level 2", GetCasualXpRequiredForLevel(2), 750);
    AssertEq("XP for level 27", GetCasualXpRequiredForLevel(27), 20000);
    AssertEq("XP for level 150", GetCasualXpRequiredForLevel(150), 455500);
    AssertEq("level 151 counts as 150", GetCasualXpRequiredForLevel(151), 455500);

    AssertEq("level at 0 XP", GetCasualLevelForXp(0), 1);
    AssertEq("level at -10 XP", GetCasualLevelForXp(-10), 1);
    AssertEq("level at 749 XP", GetCasualLevelForXp(749), 1);
    AssertEq("level at 750 XP", GetCasualLevelForXp(750), 2);
    AssertEq("level at a full tier", GetCasualLevelForXp(455500), 150);
    AssertEq("level one XP into tier 2", GetCasualLevelForXp(455501), 1);
    AssertEq("level at the end of tier 8", GetCasualLevelForXp(455500 * 8), 150);
    AssertEq("level one XP past tier 8", GetCasualLevelForXp(455500 * 8 + 1), 150);

    AssertEq("tier at 0 XP", GetCasualTierForXp(0), 1);
    AssertEq("tier at a full tier", GetCasualTierForXp(455500), 1);
    AssertEq("tier one XP later", GetCasualTierForXp(455501), 2);
    AssertEq("tier is capped at 8", GetCasualTierForXp(455500 * 20), 8);
    AssertEq("rank one XP into tier 2", GetCasualRankForXp(455501), 151);
    AssertEq("rank one XP past tier 8", GetCasualRankForXp(455500 * 8 + 1), 1200);
    AssertEq("rank far past tier 8", GetCasualRankForXp(455500 * 20), 1200);

    char grade[32];
    GetCasualGradeForLevel(25, grade, sizeof(grade));
    AssertStrEq("grade at 25", grade, "Civilian");
    GetCasualGradeForLevel(26, grade, sizeof(grade));
    AssertStrEq("grade at 26", grade, "Freelance");
    GetCasualGradeForLevel(125, grade, sizeof(grade));
    AssertStrEq("grade at 125", grade, "Assassin");
    GetCasualGradeForLevel(126, grade, sizeof(grade));
    AssertStrEq("grade at 126", grade, "Elite");
}

// Fixture: level to total XP, from game-data's casualXpRequiredForLevel.
public void RenownTest_CasualLevelParity()
{
    RequireRenownTestFixture("casual_xp");
    AssertTrue("casual_xp has entries", g_RenownTestFixtures.GotoFirstSubKey(false));
    int count = 0;
    do
    {
        char key[8];
        g_RenownTestFixtures.GetSectionName(key, sizeof(key));
        int level = StringToInt(key);
        int xp = g_RenownTestFixtures.GetNum(NULL_STRING);
        char text[64];
        FormatEx(text, sizeof(text), "XP for level %d", level);
        AssertEq(text, GetCasualXpRequiredForLevel(level), xp);
        FormatEx(text, sizeof(text), "level at %d XP", xp);
        AssertEq(text, GetCasualLevelForXp(xp), level);
        if (level > 1)
        {
            FormatEx(text, sizeof(text), "level at %d XP", xp - 1);
            AssertEq(text, GetCasualLevelForXp(xp - 1), level - 1);
        }
        count++;
    }
    while (g_RenownTestFixtures.GotoNextKey(false));
    AssertEq("every casual level checked", count, 150);
}

// ---------------------------------------------------------------- contracts

public void RenownTest_ContractMatching()
{
    AssertTrue("empty filter matches", MatchesText("Soldier", ""));
    AssertTrue("any matches", MatchesText("Soldier", "any"));
    AssertTrue("* matches", MatchesText("Soldier", "*"));
    AssertTrue("case does not matter", MatchesText("Soldier", "soldier"));
    AssertFalse("another word does not match", MatchesText("Soldier", "heavy"));
    AssertTrue("contains:", MatchesText("tf_projectile_rocket", "contains:rocket"));
    AssertFalse("contains: a missing part", MatchesText("tf_projectile_pipe", "contains:rocket"));
    AssertTrue("one of a list", MatchesText("flamethrower", "degreaser|flamethrower"));
    AssertTrue("contains: inside a list", MatchesText("backburner", "phlogistinator|contains:burn"));
    AssertFalse("none of a list", MatchesText("minigun", "degreaser|flamethrower"));
    AssertFalse("blank options match nothing", MatchesText("x", "a| |b"));

    AssertTrue("player_class is a merc filter", IsRenownMercClassFilter("player_class"));
    AssertTrue("attacker_class is a merc filter", IsRenownMercClassFilter("attacker_class"));
    AssertFalse("robot_class is not", IsRenownMercClassFilter("robot_class"));
    AssertEq("a class filter names one class", GetRenownClassFilterBits("soldier"), 1 << 3);
    AssertEq("a class list names each class", GetRenownClassFilterBits("Medic|pyro"), (1 << 5) | (1 << 7));
    AssertEq("any class is every class, not none", GetRenownClassFilterBits("any"), 0x3FE);
    AssertEq("an empty class filter fits nobody", GetRenownClassFilterBits(""), 0);
    AssertEq("an unknown class fits nobody", GetRenownClassFilterBits("robot"), 0);
    AssertTrue("an event name is looked up by name", IsPlainContractEvent("player_death"));
    AssertFalse("any, a list, contains: and no event are patterns", IsPlainContractEvent("Any") || IsPlainContractEvent("a|b") || IsPlainContractEvent("contains:robot") || IsPlainContractEvent(""));
    AssertTrue("every loaded contract is on its event once, in list order", IsContractEventIndexComplete());

    AssertEq("1 point each", ScaleContractPoints(5, 1), 5);
    AssertEq("0 points counts as 1", ScaleContractPoints(5, 0), 5);
    AssertEq("3 points each", ScaleContractPoints(5, 3), 15);
    AssertEq("a huge amount is capped first", ScaleContractPoints(2000000, 10), 10000000);

    AssertTrue("safe id", IsSafeIdentifier("mvm_decoy-1"));
    AssertFalse("empty id", IsSafeIdentifier(""));
    AssertFalse("id with a space", IsSafeIdentifier("a b"));
    AssertFalse("id with a semicolon", IsSafeIdentifier("a;b"));

    char run[32];
    strcopy(run, sizeof(run), "run 1;quit");
    SanitizeRunIdentifier(run, sizeof(run));
    AssertStrEq("run id", run, "run-1-quit");
}

// The event index (contracts_index.inc) against the loaded contracts: each
// named contract is once in its event's range (looked up in another case),
// in list order, and named plus pattern contracts are all of them.
bool IsContractEventIndexComplete()
{
    int indexed = g_PatternEventContractCount;
    for (int contract = 0; contract < g_ContractCount; contract++)
    {
        char upper[sizeof(g_ContractEvent[])];
        strcopy(upper, sizeof(upper), g_ContractEvent[contract]);
        upper[0] = CharToUpper(upper[0]);
        int first, last, found = 0;
        GetContractEventRange(upper, first, last);
        for (int index = first; index < last; index++)
        {
            found += g_EventContracts[index] == contract ? 1 : 0;
            if (index > first && g_EventContracts[index] <= g_EventContracts[index - 1])
            {
                return false;
            }
        }
        indexed += found;
        if (found != (IsPlainContractEvent(upper) ? 1 : 0))
        {
            return false;
        }
    }
    return indexed == g_ContractCount;
}
