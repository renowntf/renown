#if defined _RENOWN_MENU_LIVE_TESTS_INCLUDED
    #endinput
#endif
#define _RENOWN_MENU_LIVE_TESTS_INCLUDED

// The menus in a running game (RENOWN_TESTS builds only). Included from
// menu.inc's test block.
//
// sm_renown_test_menus has a stand-in merc join as a Soldier, fills the
// boards through the reader the API's answers go through (a season board of
// 50 with a Steam stand-in name, an empty name, a long one and a Japanese
// one; a career board; twelve nations with long names), then draws each
// screen for that merc from its own state and prints it line by line the way
// TF2 shows it ("menus live: | <line>"). Each screen must fit TF2's menu and
// show no Steam id; the season board is by season level, the nations have
// their rows and the Shop has the one store, the Mann Co. Store. Last, the
// merc types every screen's chat command. SourceMod sends no menus to bots,
// so a bot gets only the panels: the boards, My rank and the pass must come.
// It prints "menus live: PASS|FAIL <check>" lines and "menus live: DONE
// failed=<n>" (tools/plugin-test.ts --live menus).

#if defined RENOWN_TESTS

#define RENOWN_MENU_LIVE_MERC "Renown Test Merc Menus"
// The most a SourceMod radio menu or panel holds.
#define RENOWN_MENU_LIVE_PANEL 512

int g_RenownMenuLiveMerc;
int g_RenownMenuLiveFailed;
char g_RenownMenuLiveJson[8192];

void InitRenownMenuLiveTests()
{
    RegServerCmd("sm_renown_test_menus", Command_RenownTestMenus, "Test build: draw every menu screen for a stand-in merc and check what it shows");
}

void NoteRenownMenuLive(const char[] check, bool passed)
{
    PrintToServer("%s menus live: %s %s", RENOWN_TEST_TAG, passed ? "PASS" : "FAIL", check);
    if (!passed)
    {
        g_RenownMenuLiveFailed++;
    }
}

public Action Command_RenownTestMenus(int args)
{
    g_RenownMenuLiveFailed = 0;
    g_RenownMenuLiveMerc = 0;
    int client = CreateFakeClient(RENOWN_MENU_LIVE_MERC);
    if (client > 0)
    {
        ChangeClientTeam(client, RenownMercTeam());
        TF2_SetPlayerClass(client, TFClass_Soldier, false, true);
        TF2_RespawnPlayer(client);
        g_RenownMenuLiveMerc = GetClientUserId(client);
    }
    // A stand-in's state loads on Renown's one-second timer.
    CreateTimer(2.0, Timer_RenownMenuLive, 0, TIMER_FLAG_NO_MAPCHANGE);
    return Plugin_Handled;
}

public Action Timer_RenownMenuLive(Handle timer, any value)
{
    int client = GetClientOfUserId(g_RenownMenuLiveMerc);
    bool player = client > 0 && IsRenownPlayer(client);
    NoteRenownMenuLive("a stand-in merc joins as a Renown player", player);
    if (player && LoadRenownMenuLiveBoards())
    {
        CheckRenownMenuLiveRows();
        DrawRenownMenuLiveScreens(client);
        OpenRenownMenuLiveScreens(client);
    }
    if (client > 0)
    {
        KickClient(client, "Renown test");
    }
    PrintToServer("%s menus live: DONE failed=%d", RENOWN_TEST_TAG, g_RenownMenuLiveFailed);
    if (FindCommandLineParam("-renown_test_quit"))
    {
        CreateTimer(1.0, Timer_RenownTestQuit, 0);
    }
    return Plugin_Stop;
}

// ---- The boards, as the API sends them -----------------------------------------

void AddRenownMenuLiveRow(int index, const char[] row)
{
    StrCat(g_RenownMenuLiveJson, sizeof(g_RenownMenuLiveJson), index > 0 ? "," : "[");
    StrCat(g_RenownMenuLiveJson, sizeof(g_RenownMenuLiveJson), row);
}

void GetRenownMenuLiveName(int row, char[] name, int maxlen)
{
    switch (row)
    {
        case 2: strcopy(name, maxlen, "Steam 76561198000000042");
        case 4: name[0] = '\0';
        case 6: strcopy(name, maxlen, "The Longest Merc Name Anyone Has On Renown");
        // Twenty Japanese characters, three bytes each.
        case 8: strcopy(name, maxlen, "\\u30c6\\u30b9\\u30c8\\u30de\\u30fc\\u30af\\u30b9\\u30de\\u30f3\\u306e\\u30c6\\u30b9\\u30c8\\u30de\\u30fc\\u30af\\u30b9\\u30de\\u30f3\\u3055");
        default: FormatEx(name, maxlen, "Merc Number %d", row + 1);
    }
}

// Every board the screens read, through the API's own reader.
bool LoadRenownMenuLiveBoards()
{
#if defined _ripext_included_
    char name[160], row[320];
    g_RenownMenuLiveJson[0] = '\0';
    for (int index = 0; index < RENOWN_BOARD_ROWS; index++)
    {
        GetRenownMenuLiveName(index, name, sizeof(name));
        FormatEx(row, sizeof(row), "{\"rank\":%d,\"value\":%d,\"steamId\":\"765611980000%05d\",\"displayName\":\"%s\"}", index + 1, 150 - index * 2, index + 1, name);
        AddRenownMenuLiveRow(index, row);
    }
    StrCat(g_RenownMenuLiveJson, sizeof(g_RenownMenuLiveJson), "]");
    ReadRenownMenuLiveBoard(RenownBoard_Season);

    g_RenownMenuLiveJson[0] = '\0';
    for (int index = 0; index < 12; index++)
    {
        FormatEx(row, sizeof(row), "{\"rank\":%d,\"value\":%d,\"steamId\":\"765611980001%05d\",\"displayName\":\"Career Merc %d\"}", index + 1, 150 - index * 7, index + 1, index + 1);
        AddRenownMenuLiveRow(index, row);
    }
    StrCat(g_RenownMenuLiveJson, sizeof(g_RenownMenuLiveJson), "]");
    ReadRenownMenuLiveBoard(RenownBoard_Career);

    char nations[][] = {
        "GB|United Kingdom of Great Britain and Northern Ireland", "BA|Bosnia and Herzegovina", "VC|Saint Vincent and the Grenadines", "SG|Singapore",
        "JP|Japan", "AU|Australia", "DE|Germany", "BR|Brazil", "MY|Malaysia", "US|United States", "ID|Indonesia", "PH|Philippines"
    };
    char parts[2][64];
    g_RenownMenuLiveJson[0] = '\0';
    for (int index = 0; index < sizeof(nations); index++)
    {
        ExplodeString(nations[index], "|", parts, sizeof(parts), sizeof(parts[]));
        FormatEx(row, sizeof(row), "{\"country\":\"%s\",\"name\":\"%s\",\"mercs\":%d}", parts[0], parts[1], 60 - index * 4);
        AddRenownMenuLiveRow(index, row);
    }
    StrCat(g_RenownMenuLiveJson, sizeof(g_RenownMenuLiveJson), "]");
    ReadRenownMenuLiveBoard(RenownBoard_Nations);
    g_RenownNationMinMercs = 10;
    return true;
#else
    NoteRenownMenuLive("this build reads the boards (REST in Pawn)", false);
    return false;
#endif
}

#if defined _ripext_included_
void ReadRenownMenuLiveBoard(RenownBoard board)
{
    JSONArray rows = JSONArray.FromString(g_RenownMenuLiveJson);
    if (board == RenownBoard_Nations)
    {
        ReadRenownNations(rows);
    }
    else
    {
        ReadRenownBoardRows(board, rows);
    }
    delete rows;
    // Fresh, so no screen asks the API.
    g_RenownBoardLoadedAt[view_as<int>(board)] = GetEngineTime();
    g_RenownBoardFailedAt[view_as<int>(board)] = 0.0;
}
#endif

bool HasRenownMenuLiveSteamId(const char[] text)
{
    return StrContains(text, "STEAM_") != -1 || StrContains(text, "[U:1:") != -1 || StrContains(text, "7656119") != -1 || StrContains(text, "Steam 7") != -1;
}

// Whole UTF-8 characters only: no character cut in half.
bool IsRenownMenuLiveWhole(const char[] text)
{
    int length = strlen(text);
    int index = 0;
    while (index < length)
    {
        int bytes = GetRenownUtf8Bytes(text[index]);
        for (int next = 1; next < bytes; next++)
        {
            if (index + next >= length || (text[index + next] & 0xC0) != 0x80)
            {
                return false;
            }
        }
        index += bytes;
    }
    return true;
}

void CheckRenownMenuLiveRows()
{
    NoteRenownMenuLive("the season board holds the top 50", g_RenownBoardCount[view_as<int>(RenownBoard_Season)] == RENOWN_BOARD_ROWS);
    NoteRenownMenuLive("the career board holds its 12", g_RenownBoardCount[view_as<int>(RenownBoard_Career)] == 12);
    NoteRenownMenuLive("twelve nations are listed", g_RenownBoardCount[view_as<int>(RenownBoard_Nations)] == 12);
    RenownBoardRow entry;
    bool clean = true, fit = true;
    for (int index = 0; index < g_RenownBoardCount[view_as<int>(RenownBoard_Season)]; index++)
    {
        GetRenownBoardRow(RenownBoard_Season, index, entry);
        clean = clean && !HasRenownMenuLiveSteamId(entry.name) && !IsRenownSteamStandIn(entry.name);
        fit = fit && entry.name[0] != '\0' && CountRenownCharacters(entry.name) <= RENOWN_MENU_NAME_CHARS && strlen(entry.name) <= RENOWN_MENU_NAME_BYTES && IsRenownMenuLiveWhole(entry.name);
    }
    NoteRenownMenuLive("no season row shows a Steam id", clean);
    NoteRenownMenuLive("every season row has a name that fits its line", fit);
    GetRenownBoardRow(RenownBoard_Season, 2, entry);
    NoteRenownMenuLive("a Steam stand-in name reads Merc", StrEqual(entry.name, "Merc"));
    GetRenownBoardRow(RenownBoard_Season, 4, entry);
    NoteRenownMenuLive("an empty name reads Merc", StrEqual(entry.name, "Merc"));
    GetRenownBoardRow(RenownBoard_Season, 6, entry);
    NoteRenownMenuLive("a long name is cut to 18 characters", StrEqual(entry.name, "The Longest Merc N"));
    GetRenownBoardRow(RenownBoard_Season, 8, entry);
    NoteRenownMenuLive("a Japanese name is cut on a whole character", strlen(entry.name) == 36 && CountRenownCharacters(entry.name) == 12 && IsRenownMenuLiveWhole(entry.name));
}

// ---- Drawing the screens ---------------------------------------------------------

// One page of a menu the way SourceMod's radio menus draw it: the title, the
// items as "->1. text", then Back, Next and Exit. Returns its bytes.
int RenderRenownMenuLive(Menu menu, int first, char[] text, int maxlen)
{
    char item[192], info[32];
    menu.GetTitle(text, maxlen);
    StrCat(text, maxlen, "\n");
    bool paged = menu.Pagination != MENU_NO_PAGINATION;
    int per = paged ? menu.Pagination : menu.ItemCount;
    int style;
    for (int index = first; index < menu.ItemCount && index < first + per; index++)
    {
        menu.GetItem(index, info, sizeof(info), style, item, sizeof(item));
        Format(text, maxlen, "%s%s%d. %s\n", text, (style & ITEMDRAW_DISABLED) ? "" : "->", index - first + 1, item);
    }
    if (paged)
    {
        StrCat(text, maxlen, " \n");
        if (first > 0 || menu.ExitBackButton)
        {
            StrCat(text, maxlen, "->8. Back\n");
        }
        if (first + per < menu.ItemCount)
        {
            StrCat(text, maxlen, "->9. Next\n");
        }
    }
    if (menu.ExitButton || menu.ExitBackButton)
    {
        StrCat(text, maxlen, "->0. Exit\n");
    }
    return strlen(text);
}

void PrintRenownMenuLiveScreen(const char[] screen, const char[] text, int bytes)
{
    PrintToServer("%s menus live: --- %s, %d bytes ---", RENOWN_TEST_TAG, screen, bytes);
    char lines[40][128];
    int count = ExplodeString(text, "\n", lines, sizeof(lines), sizeof(lines[]));
    if (count > 0 && lines[count - 1][0] == '\0')
    {
        count--;
    }
    for (int line = 0; line < count; line++)
    {
        PrintToServer("%s menus live: | %s", RENOWN_TEST_TAG, lines[line]);
    }
}

// Notes the three checks every screen has. needs: text it must show; avoid:
// text it must not.
void JudgeRenownMenuLive(const char[] screen, bool fits, bool found, bool raw, const char[] needs, const char[] avoid, bool avoided)
{
    char check[128];
    FormatEx(check, sizeof(check), "%s fits TF2's menu", screen);
    NoteRenownMenuLive(check, fits);
    if (needs[0] != '\0')
    {
        FormatEx(check, sizeof(check), "%s shows \"%s\"", screen, needs);
        NoteRenownMenuLive(check, found);
    }
    if (avoid[0] != '\0')
    {
        FormatEx(check, sizeof(check), "%s never says \"%s\"", screen, avoid);
        NoteRenownMenuLive(check, avoided);
    }
    FormatEx(check, sizeof(check), "%s shows no Steam id", screen);
    NoteRenownMenuLive(check, !raw);
}

// Draws every page, prints the first and the last, and checks them all.
void CheckRenownMenuLiveMenu(const char[] screen, Menu menu, const char[] needs, const char[] avoid = "")
{
    char text[1024], label[96];
    bool fits = true, found = false, raw = false, avoided = true;
    int per = menu.Pagination == MENU_NO_PAGINATION || menu.ItemCount < 1 ? (menu.ItemCount > 0 ? menu.ItemCount : 1) : menu.Pagination;
    int pages = menu.ItemCount < 1 ? 1 : (menu.ItemCount + per - 1) / per;
    for (int page = 0; page < pages; page++)
    {
        int bytes = RenderRenownMenuLive(menu, page * per, text, sizeof(text));
        fits = fits && bytes <= RENOWN_MENU_MAX_BYTES;
        found = found || StrContains(text, needs) != -1;
        avoided = avoided && (avoid[0] == '\0' || StrContains(text, avoid) == -1);
        raw = raw || HasRenownMenuLiveSteamId(text);
        if (page == 0 || page == pages - 1)
        {
            FormatEx(label, sizeof(label), "%s, page %d of %d", screen, page + 1, pages);
            PrintRenownMenuLiveScreen(label, text, bytes);
        }
    }
    delete menu;
    JudgeRenownMenuLive(screen, fits, found, raw, needs, avoid, avoided);
}

// A board is a panel: its size is what SourceMod itself counts.
void CheckRenownMenuLiveBoard(int client, const char[] screen, RenownBoard board, const char[] needs)
{
    char title[48], context[96], rows[512], text[1024], label[96];
    GetRenownBoardTitle(board, "", title, sizeof(title));
    int pages = CountRenownBoardPages(g_RenownBoardCount[view_as<int>(board)]);
    bool fits = true, found = false, raw = false;
    for (int page = 0; page < pages; page++)
    {
        FormatRenownBoardContext(board, page, context, sizeof(context));
        FormatRenownBoardPage(board, page, FindRenownBoardClient(board, client), rows, sizeof(rows));
        Panel panel = BuildRenownBoardPanel(board, page, pages, title, context, rows);
        int bytes = RENOWN_MENU_LIVE_PANEL - panel.TextRemaining;
        delete panel;
        FormatEx(text, sizeof(text), "%s\n%s\n \n%s\n \n->1. %s\n->8. Back\n%s->0. Exit\n", title, context, rows, board == RenownBoard_Season ? "Career board" : "Season board", page + 1 < pages ? "->9. Next\n" : "");
        fits = fits && bytes <= RENOWN_MENU_MAX_BYTES;
        found = found || StrContains(text, needs) != -1;
        raw = raw || HasRenownMenuLiveSteamId(text);
        if (page == 0 || page == pages - 1)
        {
            FormatEx(label, sizeof(label), "%s, page %d of %d", screen, page + 1, pages);
            PrintRenownMenuLiveScreen(label, text, bytes);
        }
    }
    JudgeRenownMenuLive(screen, fits, found, raw, needs, "", true);
}

void CheckRenownMenuLiveMyRank(int client)
{
    RenownRankFacts facts;
    ReadRenownRankFacts(client, facts);
    char full[MAX_NAME_LENGTH], name[RENOWN_MENU_NAME_BYTES + 4], card[384], text[1024];
    GetClientName(client, full, sizeof(full));
    CutRenownMenuName(full, name, sizeof(name));
    FormatRenownRankCard(facts, card, sizeof(card));
    Panel panel = BuildRenownMyRankPanel(name, facts);
    int bytes = RENOWN_MENU_LIVE_PANEL - panel.TextRemaining;
    delete panel;
    FormatEx(text, sizeof(text), "My rank\n%s\n \n%s\n \n->1. Season board\n->2. Career board\n%s \n->8. Back\n->0. Exit\n", name, card, facts.seasonPlace > 0 ? "->3. Tell the server\n" : "");
    PrintRenownMenuLiveScreen("My rank (!rank)", text, bytes);
    JudgeRenownMenuLive("My rank", bytes <= RENOWN_MENU_MAX_BYTES, StrContains(text, "Season level") != -1, HasRenownMenuLiveSteamId(text), "Season level", "", true);
}

void DrawRenownMenuLiveScreens(int client)
{
    RenownHubFacts hub;
    ReadRenownHubFacts(client, hub);
    CheckRenownMenuLiveMenu("Renown (!renown)", BuildRenownHub(hub), "Ranks and boards");
    CheckRenownMenuLiveMenu("Ranks and boards (!ranks)", BuildRenownRanksMenu(GetCareerLevel(client), GetSeasonLevel(client), g_RenownBoardCount[view_as<int>(RenownBoard_Nations)] > 0), "Top nations");
    CheckRenownMenuLiveBoard(client, "Season board (!seasonboard)", RenownBoard_Season, "By season level");
    CheckRenownMenuLiveBoard(client, "Career board (!careerboard)", RenownBoard_Career, "By career level");
    CheckRenownMenuLiveMenu("Top nations (!nations)", BuildRenownNationsMenu(), "#12 Philippines");
    CheckRenownMenuLiveMyRank(client);
    CheckRenownMenuLiveMenu("Shop (!shop)", BuildRenownShopMenu(GetRenownSpellShards(client), CountRenownOwnedSpells(client), CountRenownOwnedImprints(client)), "Mann Co. Store", "store");
    CheckRenownMenuLiveMenu("My merc (!merc)", BuildRenownMercMenuFor(client), "Class mastery");
}

// ---- Typing the commands ---------------------------------------------------------

// Every screen's chat command, typed by the merc. Site and the Mann Co.
// Store open renown.tf instead of a screen.
void OpenRenownMenuLiveScreens(int client)
{
    char id[24], command[32], panels[384], menus[384];
    panels[0] = '\0';
    menus[0] = '\0';
    bool sent = true;
    for (int screen = 0; screen < RENOWN_SCREEN_COUNT; screen++)
    {
        RenownScreen which = view_as<RenownScreen>(screen);
        if (which == RenownScreen_Site || which == RenownScreen_Store)
        {
            continue;
        }
        GetRenownScreenId(which, id, sizeof(id));
        CancelClientMenu(client, true);
        FormatEx(command, sizeof(command), "sm_%s", id);
        FakeClientCommand(client, command);
        bool panel = GetClientMenu(client) == MenuSource_RawPanel;
        if (panel)
        {
            Format(panels, sizeof(panels), "%s !%s", panels, id);
        }
        else
        {
            Format(menus, sizeof(menus), "%s !%s", menus, id);
        }
        if (which == RenownScreen_SeasonBoard || which == RenownScreen_CareerBoard || which == RenownScreen_MyRank || which == RenownScreen_Pass)
        {
            sent = sent && panel;
        }
    }
    CancelClientMenu(client, true);
    PrintToServer("%s menus live: sent the merc a panel:%s", RENOWN_TEST_TAG, panels);
    PrintToServer("%s menus live: menus, which SourceMod sends to no bot:%s", RENOWN_TEST_TAG, menus);
    NoteRenownMenuLive("!seasonboard, !careerboard, !rank and !pass send their panels", sent);
}

#endif
