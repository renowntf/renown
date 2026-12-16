#if defined _RENOWN_MENU_BOARDS_INCLUDED
    #endinput
#endif
#define _RENOWN_MENU_BOARDS_INCLUDED

// Menu: Ranks and boards. The group, the Season, Career and nation boards (six
// mercs a page) and Top nations. The My rank card is in menu_rank.inc, what
// all of them show in menu_boards_data.inc. A screen whose answer is still on
// its way opens when it arrives.
// Included from menu.inc. Tests in menu_groups_tests.inc.

#define RENOWN_PANEL_KEY_NEXT 9
// An answer later than this opens nothing: the merc has moved on.
#define RENOWN_RANK_WAIT 10.0

enum RenownRankView
{
    RenownRankView_None = 0,
    RenownRankView_MyRank,
    RenownRankView_Board,
    RenownRankView_Nations
};

// What each merc waits for, and the board page they look at.
RenownRankView g_RenownRankWait[MAXPLAYERS + 1];
int g_RenownRankWaitUser[MAXPLAYERS + 1];
float g_RenownRankWaitAt[MAXPLAYERS + 1];
RenownBoard g_RenownRankBoard[MAXPLAYERS + 1];
int g_RenownRankPage[MAXPLAYERS + 1];
char g_RenownRankCountry[MAXPLAYERS + 1][4];

void WaitForRenownRanks(int client, RenownRankView view)
{
    g_RenownRankWait[client] = view;
    g_RenownRankWaitUser[client] = GetClientUserId(client);
    g_RenownRankWaitAt[client] = GetEngineTime();
}

// Another screen opened: a late answer must not cover it.
void ForgetRenownRanksWait(int client)
{
    g_RenownRankWait[client] = RenownRankView_None;
}

// An answer is in, good or bad: open what its mercs wait for. There is room
// for one nation's board, so the mercs who asked for this nation go first and
// the next nation is asked for after them.
stock void RedrawRenownRanks(RenownBoard board)
{
    char country[4];
    strcopy(country, sizeof(country), g_RenownBoardCountry);
    for (int pass = 0; pass < 2; pass++)
    {
        for (int client = 1; client <= MaxClients; client++)
        {
            bool first = board != RenownBoard_Nation || StrEqual(g_RenownRankCountry[client], country, false);
            if (first == (pass == 0))
            {
                RedrawRenownRanksFor(client, board);
            }
        }
    }
}

stock void RedrawRenownRanksFor(int client, RenownBoard board)
{
    RenownRankView view = g_RenownRankWait[client];
    if (view == RenownRankView_None || !IsRenownPlayer(client) || g_RenownRankWaitUser[client] != GetClientUserId(client))
    {
        return;
    }
    if (GetEngineTime() - g_RenownRankWaitAt[client] > RENOWN_RANK_WAIT)
    {
        ForgetRenownRanksWait(client);
    }
    else if (view == RenownRankView_MyRank && board != RenownBoard_Nation && board != RenownBoard_Nations)
    {
        DrawRenownMyRank(client, false);
    }
    else if (view == RenownRankView_Board && board == g_RenownRankBoard[client])
    {
        char country[4];
        strcopy(country, sizeof(country), g_RenownRankCountry[client]);
        ShowRenownBoard(client, board, g_RenownRankPage[client], country);
    }
    else if (view == RenownRankView_Nations && board == RenownBoard_Nations)
    {
        ShowRenownNations(client, 0);
    }
}

// ---- Ranks and boards ---------------------------------------------------------

Menu BuildRenownRanksMenu(int careerLevel, int seasonLevel, bool nations)
{
    char grade[16];
    GetCasualGradeForLevel(careerLevel, grade, sizeof(grade));
    Menu menu = new Menu(RenownRanksMenuHandler);
    menu.SetTitle("Ranks and boards\nCareer level %d %s, season level %d\n \n", careerLevel, grade, seasonLevel);
    AddRenownGroupItem(menu, RenownScreen_MyRank, "My rank", "Your levels and places");
    AddRenownGroupItem(menu, RenownScreen_SeasonBoard, "Season board", "Top mercs this season");
    AddRenownGroupItem(menu, RenownScreen_CareerBoard, "Career board", "Top mercs of all time");
    if (nations)
    {
        AddRenownGroupItem(menu, RenownScreen_Nations, "Top nations", "Countries, then their mercs");
    }
    AddRenownGroupItem(menu, RenownScreen_Records, "This mission", "Record, top 10, best, splits");
    menu.AddItem("records-site", "All boards on renown.tf");
    menu.ExitBackButton = true;
    return menu;
}

void ShowRenownRanksMenu(int client)
{
    if (!IsRenownPlayer(client))
    {
        return;
    }
    WarmRenownBoards();
    Menu menu = BuildRenownRanksMenu(GetCareerLevel(client), GetSeasonLevel(client), g_RenownBoardCount[view_as<int>(RenownBoard_Nations)] > 0);
    menu.Display(client, MENU_TIME_FOREVER);
}

public int RenownRanksMenuHandler(Menu menu, MenuAction action, int client, int item)
{
    char info[24];
    if (action == MenuAction_Select && IsRenownPlayer(client) && menu.GetItem(item, info, sizeof(info)) && StrEqual(info, "records-site"))
    {
        OpenRenownSitePage(client, "records");
        return 0;
    }
    return RenownGroupMenuHandler(menu, action, client, item);
}

// ---- A board ------------------------------------------------------------------

void GetRenownBoardTitle(RenownBoard board, const char[] country, char[] title, int maxlen)
{
    int nation = board == RenownBoard_Nation ? FindRenownNation(country) : -1;
    if (nation >= 0)
    {
        FormatEx(title, maxlen, "%s board", g_RenownNations[nation].name);
    }
    else if (board == RenownBoard_Nation)
    {
        strcopy(title, maxlen, "Nation board");
    }
    else
    {
        strcopy(title, maxlen, board == RenownBoard_Season ? "Season board" : "Career board");
    }
}

int CountRenownBoardPages(int rows)
{
    return rows < 1 ? 1 : (rows + RENOWN_BOARD_PAGE - 1) / RENOWN_BOARD_PAGE;
}

// "By season level, mercs 1 to 6 of 180". A full answer is the top 50 of a
// longer board, and says so.
void FormatRenownBoardContext(RenownBoard board, int page, char[] buffer, int maxlen)
{
    int count = g_RenownBoardCount[view_as<int>(board)];
    int first = page * RENOWN_BOARD_PAGE;
    int last = first + RENOWN_BOARD_PAGE < count ? first + RENOWN_BOARD_PAGE : count;
    FormatEx(buffer, maxlen, "By %s level, mercs %d to %d of %s%d", board == RenownBoard_Season ? "season" : "career", first + 1, last, count >= RENOWN_BOARD_ROWS ? "the top " : "", count);
}

// One page of rows, then the merc's own when it is not on the page. own: the
// merc's row in the list, or -1.
void FormatRenownBoardPage(RenownBoard board, int page, int own, char[] buffer, int maxlen)
{
    buffer[0] = '\0';
    int count = g_RenownBoardCount[view_as<int>(board)];
    int first = page * RENOWN_BOARD_PAGE;
    RenownBoardRow entry;
    for (int row = first; row < count && row < first + RENOWN_BOARD_PAGE; row++)
    {
        GetRenownBoardRow(board, row, entry);
        Format(buffer, maxlen, "%s%s#%d %s  level %d\n", buffer, row == own ? "> " : "", entry.rank, entry.name, entry.level);
    }
    if (own < 0)
    {
        Format(buffer, maxlen, "%s \nYou: not on this board yet", buffer);
    }
    else if (own < first || own >= first + RENOWN_BOARD_PAGE)
    {
        GetRenownBoardRow(board, own, entry);
        Format(buffer, maxlen, "%s \nYou: #%d  level %d", buffer, entry.rank, entry.level);
    }
    else
    {
        // The rows end in a line break already.
        buffer[strlen(buffer) - 1] = '\0';
    }
}

void ShowRenownBoard(int client, RenownBoard board, int page, const char[] country = "")
{
    if (!IsRenownPlayer(client))
    {
        return;
    }
    g_RenownRankBoard[client] = board;
    g_RenownRankPage[client] = page;
    strcopy(g_RenownRankCountry[client], sizeof(g_RenownRankCountry[]), country);
    if (AskRenownBoard(board, country))
    {
        WaitForRenownRanks(client, RenownRankView_Board);
        return;
    }
    ForgetRenownRanksWait(client);
    if (!IsRenownBoardLoaded(board))
    {
        RenownChat(client, "{error}The boards are not available right now");
        return;
    }
    char title[48], context[96], rows[512];
    GetRenownBoardTitle(board, country, title, sizeof(title));
    int pages = CountRenownBoardPages(g_RenownBoardCount[view_as<int>(board)]);
    if (g_RenownBoardCount[view_as<int>(board)] < 1)
    {
        RenownChat(client, "Nobody is on this board yet. Clear a wave to be first");
        return;
    }
    if (page >= pages)
    {
        page = pages - 1;
        g_RenownRankPage[client] = page;
    }
    FormatRenownBoardContext(board, page, context, sizeof(context));
    FormatRenownBoardPage(board, page, FindRenownBoardClient(board, client), rows, sizeof(rows));
    Panel panel = BuildRenownBoardPanel(board, page, pages, title, context, rows);
    panel.Send(client, RenownBoardPanelHandler, MENU_TIME_FOREVER);
    delete panel;
}

// One page of a board. rows: the text of FormatRenownBoardPage.
Panel BuildRenownBoardPanel(RenownBoard board, int page, int pages, const char[] title, const char[] context, const char[] rows)
{
    Panel panel = new Panel();
    SetRenownPanelHead(panel, title, "%s", context);
    panel.DrawText(rows);
    panel.DrawText(" ");
    if (board != RenownBoard_Nation)
    {
        panel.CurrentKey = 1;
        panel.DrawItem(board == RenownBoard_Season ? "Career board" : "Season board");
    }
    panel.CurrentKey = RENOWN_PANEL_KEY_BACK;
    panel.DrawItem("Back");
    if (page + 1 < pages)
    {
        panel.CurrentKey = RENOWN_PANEL_KEY_NEXT;
        panel.DrawItem("Next");
    }
    panel.CurrentKey = RENOWN_PANEL_KEY_EXIT;
    panel.DrawItem("Exit");
    return panel;
}

public int RenownBoardPanelHandler(Menu menu, MenuAction action, int client, int key)
{
    if (action != MenuAction_Select || !IsRenownPlayer(client))
    {
        return 0;
    }
    RenownBoard board = g_RenownRankBoard[client];
    int page = g_RenownRankPage[client];
    char country[4];
    strcopy(country, sizeof(country), g_RenownRankCountry[client]);
    if (key == 1)
    {
        ShowRenownBoard(client, board == RenownBoard_Season ? RenownBoard_Career : RenownBoard_Season, 0);
    }
    else if (key == RENOWN_PANEL_KEY_NEXT)
    {
        ShowRenownBoard(client, board, page + 1, country);
    }
    else if (key == RENOWN_PANEL_KEY_BACK && page > 0)
    {
        ShowRenownBoard(client, board, page - 1, country);
    }
    else if (key == RENOWN_PANEL_KEY_BACK && board == RenownBoard_Nation)
    {
        ShowRenownNations(client, 0);
    }
    else if (key == RENOWN_PANEL_KEY_BACK)
    {
        ShowRenownRanksMenu(client);
    }
    return 0;
}

// ---- Top nations --------------------------------------------------------------

Menu BuildRenownNationsMenu()
{
    Menu menu = new Menu(RenownNationsMenuHandler);
    if (g_RenownNationMinMercs > 0)
    {
        menu.SetTitle("Ranks and boards > Top nations\nA nation needs %d mercs to place\n \n", g_RenownNationMinMercs);
    }
    else
    {
        menu.SetTitle("Ranks and boards > Top nations\n \n");
    }
    char item[96];
    for (int nation = 0; nation < g_RenownBoardCount[view_as<int>(RenownBoard_Nations)]; nation++)
    {
        FormatEx(item, sizeof(item), "#%d %s\n  %d merc%s\n \n", nation + 1, g_RenownNations[nation].name, g_RenownNations[nation].mercs, g_RenownNations[nation].mercs == 1 ? "" : "s");
        menu.AddItem(g_RenownNations[nation].code, item);
    }
    // Six, not seven: long country names would not fit TF2's menu.
    menu.Pagination = 6;
    menu.ExitBackButton = true;
    return menu;
}

void ShowRenownNations(int client, int firstItem)
{
    if (!IsRenownPlayer(client))
    {
        return;
    }
    if (AskRenownBoard(RenownBoard_Nations))
    {
        WaitForRenownRanks(client, RenownRankView_Nations);
        return;
    }
    ForgetRenownRanksWait(client);
    if (!IsRenownBoardLoaded(RenownBoard_Nations))
    {
        RenownChat(client, "{error}The boards are not available right now");
        return;
    }
    if (g_RenownBoardCount[view_as<int>(RenownBoard_Nations)] < 1)
    {
        RenownChat(client, "No nation has enough mercs to place yet");
        return;
    }
    Menu menu = BuildRenownNationsMenu();
    menu.DisplayAt(client, firstItem, MENU_TIME_FOREVER);
}

public int RenownNationsMenuHandler(Menu menu, MenuAction action, int client, int item)
{
    if (action == MenuAction_End)
    {
        delete menu;
        return 0;
    }
    if (action == MenuAction_Cancel)
    {
        if (item == MenuCancel_ExitBack && IsRenownPlayer(client))
        {
            ShowRenownRanksMenu(client);
        }
        return 0;
    }
    char code[8];
    if (action == MenuAction_Select && IsRenownPlayer(client) && menu.GetItem(item, code, sizeof(code)))
    {
        ShowRenownBoard(client, RenownBoard_Nation, 0, code);
    }
    return 0;
}
