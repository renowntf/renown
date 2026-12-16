#if defined _RENOWN_MENU_GROUPS_TESTS_INCLUDED
    #endinput
#endif
#define _RENOWN_MENU_GROUPS_TESTS_INCLUDED

// Tests of the menu's groups: the words that lead to them, the text rules of
// menu_text.inc, and that the fullest screen still fits TF2's menu.
// Included from menu.inc in test builds. Runs in the "menu screens" suite.

void AssertRenownWord(const char[] word, RenownScreen screen)
{
    AssertEq(word, view_as<int>(FindRenownScreen(word)), view_as<int>(screen));
}

// What TF2 gets for one page of a menu: the title, "->1. " before each item
// and the keys at the bottom.
int MeasureRenownMenuPage(Menu menu, int first, int count)
{
    char text[256], info[24];
    menu.GetTitle(text, sizeof(text));
    int bytes = strlen(text) + 1;
    int style;
    for (int item = first; item < menu.ItemCount && item < first + count; item++)
    {
        menu.GetItem(item, info, sizeof(info), style, text, sizeof(text));
        bytes += strlen(text) + 6;
    }
    // "->8. Back\n->9. Next\n0. Exit\n".
    return bytes + 28;
}

void AssertRenownMenuFits(const char[] label, Menu menu, int pageItems)
{
    for (int first = 0; first < menu.ItemCount; first += pageItems)
    {
        int bytes = MeasureRenownMenuPage(menu, first, pageItems);
        if (bytes > RENOWN_MENU_MAX_BYTES)
        {
            AssertEq(label, bytes, RENOWN_MENU_MAX_BYTES);
        }
    }
    AssertTrue(label, menu.ItemCount > 0);
    delete menu;
}

void RunRenownMenuWordTests()
{
    AssertRenownWord("sm_ranks", RenownScreen_Ranks);
    AssertRenownWord("sm_lb", RenownScreen_Ranks);
    AssertRenownWord("sm_rank", RenownScreen_MyRank);
    AssertRenownWord("sm_level", RenownScreen_MyRank);
    AssertRenownWord("sm_seasonboard", RenownScreen_SeasonBoard);
    AssertRenownWord("sm_careerboard", RenownScreen_CareerBoard);
    AssertRenownWord("sm_nations", RenownScreen_Nations);
    AssertRenownWord("sm_shop", RenownScreen_Shop);
    AssertRenownWord("sm_mannco", RenownScreen_Store);
    AssertRenownWord("sm_armory", RenownScreen_Armory);
    AssertRenownWord("sm_pass", RenownScreen_Pass);
    AssertRenownWord("sm_merc", RenownScreen_Merc);
    // A word stands for one screen: the first one wins, so a second use of it
    // would never open.
    char words[RENOWN_SCREEN_MAX_WORDS][24];
    for (int screen = 0; screen < RENOWN_SCREEN_COUNT; screen++)
    {
        int count = ExplodeString(g_RenownScreenWords[screen], "|", words, sizeof(words), sizeof(words[]));
        for (int index = 0; index < count; index++)
        {
            AssertEq(words[index], view_as<int>(FindRenownScreen(words[index])), screen);
        }
    }
}

void RunRenownMenuTextTests()
{
    char text[64];
    FormatRenownThousands(999, text, sizeof(text));
    AssertStrEq("no comma under a thousand", text, "999");
    FormatRenownThousands(1240, text, sizeof(text));
    AssertStrEq("one comma", text, "1,240");
    FormatRenownThousands(1000005, text, sizeof(text));
    AssertStrEq("zeros stay", text, "1,000,005");
    FormatRenownThousands(-1500, text, sizeof(text));
    AssertStrEq("below zero", text, "-1,500");

    CutRenownMenuName("Pootis", text, sizeof(text));
    AssertStrEq("a short name stays", text, "Pootis");
    CutRenownMenuName("The Administrator of Mann", text, sizeof(text));
    AssertEq("a long name is cut", CountRenownCharacters(text), RENOWN_MENU_NAME_CHARS);
    // Four Japanese letters, three bytes each: never half of one.
    CutRenownMenuName("\xE3\x81\x82\xE3\x81\x82\xE3\x81\x82\xE3\x81\x82", text, sizeof(text), 18, 10);
    AssertEq("whole letters only", strlen(text), 9);
    AssertEq("three of them", CountRenownCharacters(text), 3);
    CutRenownMenuName("two\nlines", text, sizeof(text));
    AssertStrEq("one line", text, "two lines");

    AssertTrue("a Steam id is no name", IsRenownSteamStandIn("Steam 123456"));
    AssertFalse("Steam Engine is one", IsRenownSteamStandIn("Steam Engine"));
    AssertFalse("so is Steam", IsRenownSteamStandIn("Steam"));
    strcopy(text, sizeof(text), "Steam 123456");
    FixRenownApiName(text, sizeof(text), "");
    AssertStrEq("boards never show a raw id", text, "Merc");
    strcopy(text, sizeof(text), "Saxton");
    FixRenownApiName(text, sizeof(text), "");
    AssertStrEq("a real name stays", text, "Saxton");

    FormatRenownPlace(0, 35, 50, text, sizeof(text));
    AssertStrEq("no place, no words", text, "");
    FormatRenownPlace(6, 35, 50, text, sizeof(text));
    AssertStrEq("a place", text, "place 6 of 35");
    FormatRenownPlace(6, 50, 50, text, sizeof(text));
    AssertStrEq("a full board is the top 50", text, "place 6 of the top 50");
    FormatRenownPlace(6, 0, 0, text, sizeof(text));
    AssertStrEq("an unknown total", text, "place 6");

    int earned, needed;
    int level7 = GetCasualXpRequiredForLevel(7), level8 = GetCasualXpRequiredForLevel(8);
    AssertTrue("level 7 has a next level", GetRenownLevelProgress(level7 + 10, 7, earned, needed));
    AssertEq("XP in the level", earned, 10);
    AssertEq("XP it takes", needed, level8 - level7);
    AssertFalse("level 150 has none", GetRenownLevelProgress(GetCasualXpRequiredForLevel(150), 150, earned, needed));
    FormatRenownLevelProgress(0, 100, 100, text, sizeof(text));
    AssertStrEq("the top pass level", text, "Every level reached");
}

// A board of 50 mercs whose names are as long as a row lets them be.
void FillRenownTestBoard(RenownBoard board)
{
    RenownBoardRow entry;
    for (int index = 0; index < RENOWN_MENU_NAME_BYTES; index++)
    {
        entry.name[index] = 'W';
    }
    entry.name[RENOWN_MENU_NAME_BYTES] = '\0';
    entry.level = 150;
    strcopy(entry.steamId, sizeof(entry.steamId), "0");
    for (int row = 0; row < RENOWN_BOARD_ROWS; row++)
    {
        entry.rank = row + 1;
        g_RenownBoardRows[view_as<int>(board) * RENOWN_BOARD_ROWS + row] = entry;
    }
    g_RenownBoardCount[view_as<int>(board)] = RENOWN_BOARD_ROWS;
}

void RunRenownMenuBoardTests()
{
    AssertEq("an empty board has a page", CountRenownBoardPages(0), 1);
    AssertEq("six mercs are one page", CountRenownBoardPages(6), 1);
    AssertEq("seven are two", CountRenownBoardPages(7), 2);
    AssertEq("fifty are nine", CountRenownBoardPages(50), 9);

    int season = view_as<int>(RenownBoard_Season);
    int nations = view_as<int>(RenownBoard_Nations);
    int seasonCount = g_RenownBoardCount[season], nationCount = g_RenownBoardCount[nations];
    int minMercs = g_RenownNationMinMercs;
    FillRenownTestBoard(RenownBoard_Season);
    char context[96], rows[512];
    FormatRenownBoardContext(RenownBoard_Season, 7, context, sizeof(context));
    AssertStrEq("the board says what it shows", context, "By season level, mercs 43 to 48 of the top 50");
    FormatRenownBoardContext(RenownBoard_Season, 8, context, sizeof(context));
    AssertStrEq("the last page is short", context, "By season level, mercs 49 to 50 of the top 50");
    // The merc's own row is on another page, so it has a line of its own.
    FormatRenownBoardPage(RenownBoard_Season, 7, 49, rows, sizeof(rows));
    AssertTrue("your own row is on every page", StrContains(rows, "You: #50  level 150") != -1);
    // Title, context, blank lines, "1. Career board", Back, Next and Exit.
    int bytes = strlen("Season board") + strlen("By season level, mercs 43 to 48 of the top 50") + strlen(rows) + 7 + 19 + 28;
    AssertTrue("the longest board page fits", bytes <= RENOWN_MENU_MAX_BYTES);
    FormatRenownBoardPage(RenownBoard_Season, 8, 49, rows, sizeof(rows));
    AssertTrue("your row is marked", StrContains(rows, "> #50 ") != -1);
    AssertTrue("and not said twice", StrContains(rows, "You:") == -1);
    FormatRenownBoardPage(RenownBoard_Season, 0, -1, rows, sizeof(rows));
    AssertTrue("not on the board yet", StrContains(rows, "You: not on this board yet") != -1);

    g_RenownNationMinMercs = 10;
    g_RenownBoardCount[nations] = RENOWN_NATIONS_MAX;
    RenownNation entry;
    strcopy(entry.code, sizeof(entry.code), "SG");
    strcopy(entry.name, sizeof(entry.name), "WWWWWWWWWWWWWWWWWWWWWWWW");
    entry.mercs = 999;
    for (int nation = 0; nation < RENOWN_NATIONS_MAX; nation++)
    {
        g_RenownNations[nation] = entry;
    }
    AssertRenownMenuFits("every nations page fits", BuildRenownNationsMenu(), 6);

    // Back to empty: the next screen asks the API again.
    g_RenownBoardCount[season] = 0;
    g_RenownBoardCount[nations] = 0;
    g_RenownBoardLoadedAt[season] = 0.0;
    g_RenownBoardLoadedAt[nations] = 0.0;
    g_RenownNationMinMercs = minMercs;
    if (seasonCount > 0 || nationCount > 0)
    {
        WarmRenownBoards();
    }
}

void RunRenownMenuSizeTests()
{
    RenownHubFacts facts;
    facts.careerLevel = 150;
    facts.seasonLevel = 150;
    facts.live = true;
    strcopy(facts.mode, sizeof(facts.mode), "Attack on Teufort");
    facts.wave = 88;
    facts.waves = 99;
    facts.contracts = 99;
    facts.contractsDone = 99;
    facts.seasonPlace = 50;
    facts.seasonTotal = 50;
    facts.shards = 1234567;
    facts.classIndex = 9;
    facts.masteryRank = 3;
    facts.tokens = 1234;
    AssertRenownMenuFits("the fullest hub fits", BuildRenownHub(facts), 10);
    char status[64];
    FormatRenownHubLive(facts, status, sizeof(status));
    AssertStrEq("a run in the hub", status, "Attack on Teufort, wave 88 of 99");
    facts.waves = 0;
    FormatRenownHubLive(facts, status, sizeof(status));
    AssertStrEq("waves with no end", status, "Attack on Teufort, wave 88");
    facts.live = false;
    FormatRenownHubLive(facts, status, sizeof(status));
    AssertStrEq("no run", status, "Between runs");
    FormatRenownHubMerc(facts, status, sizeof(status));
    AssertStrEq("my merc in the hub", status, "Engineer rank III, 1,234 tokens");
    facts.masteryRank = 0;
    facts.tokens = 1;
    FormatRenownHubMerc(facts, status, sizeof(status));
    AssertStrEq("no rank yet", status, "1 token, stats and ranks");

    AssertRenownMenuFits("Ranks and boards fits", BuildRenownRanksMenu(150, 150, true), 7);
    AssertRenownMenuFits("the Shop fits", BuildRenownShopMenu(1234567, RENOWN_MAX_SPELLS, 0), 7);
    AssertRenownMenuFits("My merc fits", BuildRenownMercMenu("WWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWW", "WWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWW", 9, 3, 1234567), 7);

    RenownRankFacts card;
    card.careerLevel = 149;
    card.careerXp = GetCasualXpRequiredForLevel(149);
    card.careerPlace = 50;
    card.careerTotal = 50;
    card.seasonLevel = 150;
    card.seasonPlace = 50;
    card.seasonTotal = 50;
    card.boards = true;
    card.records = true;
    card.recordsPlace = 9999;
    card.recordsRanked = 9999;
    card.recordsPoints = 1234567;
    strcopy(card.recordsTier, sizeof(card.recordsTier), "WWWWWWWWWWWWWWWWWWWWWWW");
    char text[384];
    FormatRenownRankCard(card, text, sizeof(text));
    // Title, name, three keys, Back and Exit.
    AssertTrue("the fullest rank card fits", strlen(text) + RENOWN_MENU_NAME_BYTES + 100 <= RENOWN_MENU_MAX_BYTES);
    AssertTrue("the season place", StrContains(text, "Season level 150, place 50 of the top 50") != -1);
    card.recordsPlace = 0;
    card.careerPlace = 0;
    card.seasonPlace = 0;
    card.boards = false;
    FormatRenownRankCard(card, text, sizeof(text));
    AssertTrue("no timed runs", StrContains(text, "Records: no timed runs this season") != -1);
    AssertTrue("no boards", StrContains(text, "Board places are not available right now") != -1);
    AssertTrue("no place of 0", StrContains(text, "place 0") == -1);
}

void RunRenownMenuGroupsTests()
{
    RunRenownMenuWordTests();
    RunRenownMenuTextTests();
    RunRenownMenuBoardTests();
    RunRenownMenuSizeTests();
}
