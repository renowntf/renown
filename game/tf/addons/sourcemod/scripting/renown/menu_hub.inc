#if defined _RENOWN_MENU_HUB_INCLUDED
    #endinput
#endif
#define _RENOWN_MENU_HUB_INCLUDED

// Menu: the hub, !renown, and two of its groups, Shop and My merc, with the
// Season pass card. Every item says one thing about the merc who opened it,
// from what this server already knows: the hub never waits for the API.
// Ranks and boards is in menu_boards.inc, Settings and help in menu_more.inc.
// Included from menu.inc. Tests in menu_groups_tests.inc.

#define RENOWN_PASS_KEY_SITE 1

// What the hub says. Numbers of 0 that mean "not known" drop their words.
enum struct RenownHubFacts
{
    int careerLevel;
    int seasonLevel;
    bool live;
    // One wave with no end (one_wave.inc).
    bool endless;
    char mode[32];
    int wave;
    // 0 when the run has no set length.
    int waves;
    int contractsDone;
    int contracts;
    int seasonPlace;
    int seasonTotal;
    // Australium bars, -1 while the API has not said.
    int bars;
    int classIndex;
    // The highest mastery rank reached with that class, 0 for none.
    int masteryRank;
    int tokens;
}

// The highest mastery rank the merc has reached with a class, 0 for none.
int GetRenownMasteryTopRank(int client, int classIndex)
{
    if (classIndex < 1)
    {
        return 0;
    }
    for (int rank = RENOWN_MASTERY_RANKS; rank >= 1; rank--)
    {
        if (IsRenownMasteryRankBehind(client, classIndex, rank))
        {
            return rank;
        }
    }
    return 0;
}

void ReadRenownHubFacts(int client, RenownHubFacts facts)
{
    facts.careerLevel = GetCareerLevel(client);
    facts.seasonLevel = GetSeasonLevel(client);
    facts.live = g_RunActive;
    facts.endless = IsRenownOneWaveRun();
    strcopy(facts.mode, sizeof(facts.mode), GetModeDisplayName());
    facts.wave = g_Wave;
    // The waves of an Expedition or a Gauntlet go on until the squad falls.
    facts.waves = g_Mode == Mode_Expedition ? 0 : GetRenownTotalWaves();
    facts.contracts = CountRenownMapContracts(client, facts.contractsDone);
    facts.seasonPlace = GetRenownBoardPlace(RenownBoard_Season, client);
    facts.seasonTotal = g_RenownBoardCount[view_as<int>(RenownBoard_Season)];
    facts.bars = GetRenownBars(client);
    facts.classIndex = GetRenownMasteryClass(client);
    facts.masteryRank = GetRenownMasteryTopRank(client, facts.classIndex);
    facts.tokens = CountPlayerTokens(client);
}

// Each line under an item is at most RENOWN_MENU_STATUS_CHARS long.
void FormatRenownHubLive(RenownHubFacts facts, char[] buffer, int maxlen)
{
    if (!facts.live)
    {
        strcopy(buffer, maxlen, "Between runs");
    }
    else if (facts.endless)
    {
        FormatEx(buffer, maxlen, "%s, endless", facts.mode);
    }
    else if (facts.wave < 1)
    {
        strcopy(buffer, maxlen, "Before the first wave");
    }
    else if (facts.waves < facts.wave)
    {
        FormatEx(buffer, maxlen, "%s, wave %d", facts.mode, facts.wave);
    }
    else
    {
        FormatEx(buffer, maxlen, "%s, wave %d of %d", facts.mode, facts.wave, facts.waves);
        if (strlen(buffer) > RENOWN_MENU_STATUS_CHARS)
        {
            FormatEx(buffer, maxlen, "Wave %d of %d", facts.wave, facts.waves);
        }
    }
}

void FormatRenownHubMerc(RenownHubFacts facts, char[] buffer, int maxlen)
{
    char tokens[16];
    FormatRenownThousands(facts.tokens, tokens, sizeof(tokens));
    if (facts.classIndex < 1 || facts.masteryRank < 1)
    {
        FormatEx(buffer, maxlen, "%s token%s, stats and ranks", tokens, facts.tokens == 1 ? "" : "s");
        return;
    }
    FormatEx(buffer, maxlen, "%s rank %s, %s token%s", g_RenownMasteryClassNames[facts.classIndex], g_RenownMasteryNumerals[facts.masteryRank], tokens, facts.tokens == 1 ? "" : "s");
    if (strlen(buffer) > RENOWN_MENU_STATUS_CHARS)
    {
        FormatEx(buffer, maxlen, "%s rank %s", g_RenownMasteryClassNames[facts.classIndex], g_RenownMasteryNumerals[facts.masteryRank]);
    }
}

Menu BuildRenownHub(RenownHubFacts facts)
{
    char grade[16], status[64];
    GetCasualGradeForLevel(facts.careerLevel, grade, sizeof(grade));
    Menu menu = new Menu(RenownGroupMenuHandler);
    menu.SetTitle("Renown\nCareer level %d %s, season level %d\n \n", facts.careerLevel, grade, facts.seasonLevel);
    FormatRenownHubLive(facts, status, sizeof(status));
    AddRenownGroupItem(menu, RenownScreen_Live, "Live match", "%s", status);
    if (facts.contracts > 0)
    {
        AddRenownGroupItem(menu, RenownScreen_Contracts, "Contracts", "%d of %d done on this map", facts.contractsDone, facts.contracts);
    }
    else
    {
        AddRenownGroupItem(menu, RenownScreen_Contracts, "Contracts", "None count on this map");
    }
    if (facts.seasonPlace > 0)
    {
        FormatRenownPlace(facts.seasonPlace, facts.seasonTotal, RENOWN_BOARD_ROWS, status, sizeof(status));
        AddRenownGroupItem(menu, RenownScreen_Ranks, "Ranks and boards", "Season %s", status);
    }
    else
    {
        AddRenownGroupItem(menu, RenownScreen_Ranks, "Ranks and boards", "Season, career and records");
    }
    if (facts.bars >= 0)
    {
        char bars[48];
        FormatRenownBarCount(facts.bars, bars, sizeof(bars));
        AddRenownGroupItem(menu, RenownScreen_Shop, "Shop", "%s", bars);
    }
    else
    {
        AddRenownGroupItem(menu, RenownScreen_Shop, "Shop", "Spells, imprints, Mann Co. Store");
    }
    AddRenownGroupItem(menu, RenownScreen_Pass, "Season pass", "Level %d", facts.seasonLevel);
    FormatRenownHubMerc(facts, status, sizeof(status));
    AddRenownGroupItem(menu, RenownScreen_Merc, "My merc", "%s", status);
    AddRenownGroupItem(menu, RenownScreen_Settings, "Settings and help", "Timer HUD, callouts, guide");
    // Seven items on one page, with Exit on 0.
    menu.Pagination = MENU_NO_PAGINATION;
    menu.ExitButton = true;
    return menu;
}

void ShowRenownMainMenu(int client)
{
    if (!IsRenownPlayer(client))
    {
        return;
    }
    ForgetRenownRanksWait(client);
    WarmRenownBoards();
    RenownHubFacts facts;
    ReadRenownHubFacts(client, facts);
    Menu menu = BuildRenownHub(facts);
    menu.Display(client, MENU_TIME_FOREVER);
}

// ---- Shop ---------------------------------------------------------------------

int CountRenownOwnedSpells(int client)
{
    int owned = 0;
    for (int spell = 0; spell < RENOWN_MAX_SPELLS; spell++)
    {
        if (OwnsRenownSpell(client, spell))
        {
            owned++;
        }
    }
    return owned;
}

int CountRenownOwnedImprints(int client)
{
    int owned = 0;
    for (int item = RENOWN_MAX_SPELLS; item < RENOWN_MAX_SPELL_SHOP_ITEMS; item++)
    {
        if (GetCookieInt(client, g_CookieSpellShopOwned[item]) > 0)
        {
            owned++;
        }
    }
    return owned;
}

// Spells, the Free armory and the Mann Co. Store (on renown.tf) all take
// Australium bars, from the one wallet on renown.tf. bars is -1 while unknown.
Menu BuildRenownShopMenu(int bars, int spells, int imprints)
{
    char balance[48];
    FormatRenownBarBalance(bars, balance, sizeof(balance));
    Menu menu = new Menu(RenownGroupMenuHandler);
    menu.SetTitle("Shop\n%s\n \n", balance);
    AddRenownGroupItem(menu, RenownScreen_Spells, "Spells", "%d of %d owned. Expeditions only", spells, RENOWN_MAX_SPELLS);
    AddRenownGroupItem(menu, RenownScreen_Armory, "Free armory", "Weapon imprints, %d of %d owned", imprints, RENOWN_MAX_SPELL_SHOP_ITEMS - RENOWN_MAX_SPELLS);
    AddRenownGroupItem(menu, RenownScreen_Store, "Mann Co. Store", "On renown.tf, for Australium bars");
    menu.ExitBackButton = true;
    return menu;
}

void ShowRenownShopMenu(int client)
{
    if (!IsRenownPlayer(client))
    {
        return;
    }
    Menu menu = BuildRenownShopMenu(GetRenownBars(client), CountRenownOwnedSpells(client), CountRenownOwnedImprints(client));
    menu.Display(client, MENU_TIME_FOREVER);
}

// ---- Season pass --------------------------------------------------------------

// The pass level is the season level. What each level pays and what waits to
// be claimed is on renown.tf, so that is where its key leads.
void ShowRenownPassPanel(int client)
{
    if (!IsRenownPlayer(client))
    {
        return;
    }
    int level = GetSeasonLevel(client);
    char progress[64];
    FormatRenownLevelProgress(GetRenownSeasonXp(client), level, RENOWN_SEASON_PASS_MAX_LEVELS, progress, sizeof(progress));
    Panel panel = new Panel();
    SetRenownPanelHead(panel, "Season pass", "Season level %d", level);
    panel.DrawText(progress);
    panel.DrawText("A reward on every level, claimed on renown.tf");
    panel.DrawText(" ");
    panel.CurrentKey = RENOWN_PASS_KEY_SITE;
    panel.DrawItem("See the pass on renown.tf");
    DrawRenownPanelFooter(panel);
    panel.Send(client, RenownPassPanelHandler, MENU_TIME_FOREVER);
    delete panel;
}

public int RenownPassPanelHandler(Menu menu, MenuAction action, int client, int key)
{
    if (action == MenuAction_Select && key == RENOWN_PASS_KEY_SITE && IsRenownPlayer(client))
    {
        OpenRenownSitePage(client, "pass");
        return 0;
    }
    return RenownMainPanelHandler(menu, action, client, key);
}

// ---- My merc ------------------------------------------------------------------

// title: the one the merc wears, or empty. classIndex 0: no class picked.
Menu BuildRenownMercMenu(const char[] name, const char[] title, int classIndex, int rank, int tokens)
{
    Menu menu = new Menu(RenownGroupMenuHandler);
    menu.SetTitle("My merc\n%s%s%s\n \n", name, title[0] != '\0' ? ", " : "", title);
    AddRenownGroupItem(menu, RenownScreen_Stats, "My stats", "Kills, damage, waves and time");
    if (classIndex < 1)
    {
        AddRenownGroupItem(menu, RenownScreen_Mastery, "Class mastery", "Five ranks for each class");
    }
    else if (rank < 1)
    {
        AddRenownGroupItem(menu, RenownScreen_Mastery, "Class mastery", "%s, no rank yet", g_RenownMasteryClassNames[classIndex]);
    }
    else
    {
        AddRenownGroupItem(menu, RenownScreen_Mastery, "Class mastery", "%s, rank %s of V", g_RenownMasteryClassNames[classIndex], g_RenownMasteryNumerals[rank]);
    }
    char number[16];
    FormatRenownThousands(tokens, number, sizeof(number));
    AddRenownGroupItem(menu, RenownScreen_Tokens, "Tokens", "%s held. Craft and slot them", number);
    AddRenownGroupItem(menu, RenownScreen_Site, "Achievements", "Your coins, on renown.tf");
    menu.ExitBackButton = true;
    return menu;
}

void ShowRenownMercMenu(int client)
{
    if (!IsRenownPlayer(client))
    {
        return;
    }
    Menu menu = BuildRenownMercMenuFor(client);
    menu.Display(client, MENU_TIME_FOREVER);
}

// My merc as this merc sees it: their name, the title they wear, their class.
Menu BuildRenownMercMenuFor(int client)
{
    char full[MAX_NAME_LENGTH], name[RENOWN_MENU_NAME_BYTES + 4], worn[64], title[40], titleHex[8], nameHex[8];
    GetClientName(client, full, sizeof(full));
    CutRenownMenuName(full, name, sizeof(name));
    GetRenownCosmeticChatLook(client, worn, sizeof(worn), titleHex, sizeof(titleHex), nameHex, sizeof(nameHex));
    CutRenownMenuName(worn, title, sizeof(title), 36);
    int classIndex = GetRenownMasteryClass(client);
    return BuildRenownMercMenu(name, title, classIndex, GetRenownMasteryTopRank(client, classIndex), CountPlayerTokens(client));
}
