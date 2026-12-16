#if defined _RENOWN_MENU_RANK_INCLUDED
    #endinput
#endif
#define _RENOWN_MENU_RANK_INCLUDED

// Menu: My rank, !rank. The merc's levels, their places on the boards and
// their season's records, as the API last gave them (menu_boards_data.inc).
// Included from menu.inc, after menu_boards.inc. Tests in
// menu_groups_tests.inc.

#define RENOWN_RANK_KEY_SEASON 1
#define RENOWN_RANK_KEY_CAREER 2
#define RENOWN_RANK_KEY_TELL 3
// "Tell the server" once a minute for each merc.
#define RENOWN_RANK_TELL_GAP 60.0

int g_RenownRankTellUser[MAXPLAYERS + 1];
float g_RenownRankTellAt[MAXPLAYERS + 1];

// What the card says. The levels are the game's own, as on every other
// screen. A place of 0 is not known and drops its words.
enum struct RenownRankFacts
{
    int careerLevel;
    int careerXp;
    int careerPlace;
    int careerTotal;
    int seasonLevel;
    int seasonPlace;
    int seasonTotal;
    // Whether both boards answered.
    bool boards;
    // Whether the records row is known; its place is 0 with no timed runs.
    bool records;
    int recordsPlace;
    int recordsPoints;
    int recordsRanked;
    char recordsTier[24];
}

void ReadRenownRankFacts(int client, RenownRankFacts facts)
{
    facts.careerLevel = GetCareerLevel(client);
    facts.careerXp = GetRenownCareerXp(client);
    facts.seasonLevel = GetSeasonLevel(client);
    facts.boards = IsRenownBoardLoaded(RenownBoard_Season) && IsRenownBoardLoaded(RenownBoard_Career);
    if (facts.boards)
    {
        facts.careerPlace = GetRenownBoardPlace(RenownBoard_Career, client);
        facts.careerTotal = g_RenownBoardCount[view_as<int>(RenownBoard_Career)];
        facts.seasonPlace = GetRenownBoardPlace(RenownBoard_Season, client);
        facts.seasonTotal = g_RenownBoardCount[view_as<int>(RenownBoard_Season)];
    }
    RenownRecordsRow row;
    row = g_RenownRecordsRow[client];
    if (row.userId == GetClientUserId(client) && row.known)
    {
        facts.records = true;
        facts.recordsPlace = row.place;
        facts.recordsPoints = row.points;
        facts.recordsRanked = g_RenownRecordsRanked;
        strcopy(facts.recordsTier, sizeof(facts.recordsTier), row.tier);
    }
}

// Everything between the name and the keys.
void FormatRenownRankCard(RenownRankFacts facts, char[] buffer, int maxlen)
{
    char grade[16], place[48], progress[64];
    GetCasualGradeForLevel(facts.careerLevel, grade, sizeof(grade));
    FormatRenownPlace(facts.careerPlace, facts.careerTotal, RENOWN_BOARD_ROWS, place, sizeof(place));
    FormatRenownLevelProgress(facts.careerXp, facts.careerLevel, 150, progress, sizeof(progress));
    FormatEx(buffer, maxlen, "Career level %d %s%s%s\n%s\n \n", facts.careerLevel, grade, place[0] != '\0' ? ", " : "", place, progress);
    FormatRenownPlace(facts.seasonPlace, facts.seasonTotal, RENOWN_BOARD_ROWS, place, sizeof(place));
    Format(buffer, maxlen, "%sSeason level %d%s%s", buffer, facts.seasonLevel, place[0] != '\0' ? ", " : "", place);
    if (facts.records && facts.recordsPlace > 0)
    {
        char points[16];
        FormatRenownThousands(facts.recordsPoints, points, sizeof(points));
        FormatRenownPlace(facts.recordsPlace, facts.recordsRanked, 0, place, sizeof(place));
        Format(buffer, maxlen, "%s\nRecords: %s points, %s, %s", buffer, points, facts.recordsTier, place);
    }
    else if (facts.records)
    {
        Format(buffer, maxlen, "%s\nRecords: no timed runs this season", buffer);
    }
    if (!facts.boards)
    {
        Format(buffer, maxlen, "%s\nBoard places are not available right now", buffer);
    }
}

void ShowRenownMyRank(int client)
{
    DrawRenownMyRank(client, true);
}

// ask: false when an answer just came, so a failure is not asked again.
void DrawRenownMyRank(int client, bool ask)
{
    if (!IsRenownPlayer(client))
    {
        return;
    }
    bool waiting = AskRenownBoard(RenownBoard_Season);
    waiting = AskRenownBoard(RenownBoard_Career) || waiting;
    waiting = AskRenownRecordsRow(client) || waiting;
    if (waiting)
    {
        if (ask)
        {
            WaitForRenownRanks(client, RenownRankView_MyRank);
        }
        return;
    }
    ForgetRenownRanksWait(client);
    RenownRankFacts facts;
    ReadRenownRankFacts(client, facts);
    char full[MAX_NAME_LENGTH], name[RENOWN_MENU_NAME_BYTES + 4];
    GetClientName(client, full, sizeof(full));
    CutRenownMenuName(full, name, sizeof(name));
    Panel panel = BuildRenownMyRankPanel(name, facts);
    panel.Send(client, RenownMyRankPanelHandler, MENU_TIME_FOREVER);
    delete panel;
}

// name: the name of the merc, cut to fit a line.
Panel BuildRenownMyRankPanel(const char[] name, RenownRankFacts facts)
{
    char card[384];
    FormatRenownRankCard(facts, card, sizeof(card));
    Panel panel = new Panel();
    SetRenownPanelHead(panel, "My rank", "%s", name);
    panel.DrawText(card);
    panel.DrawText(" ");
    panel.CurrentKey = RENOWN_RANK_KEY_SEASON;
    panel.DrawItem("Season board");
    panel.CurrentKey = RENOWN_RANK_KEY_CAREER;
    panel.DrawItem("Career board");
    if (facts.seasonPlace > 0)
    {
        panel.CurrentKey = RENOWN_RANK_KEY_TELL;
        panel.DrawItem("Tell the server");
    }
    DrawRenownPanelFooter(panel);
    return panel;
}

public int RenownMyRankPanelHandler(Menu menu, MenuAction action, int client, int key)
{
    if (action != MenuAction_Select || !IsRenownPlayer(client))
    {
        return 0;
    }
    switch (key)
    {
        case RENOWN_RANK_KEY_SEASON: ShowRenownBoard(client, RenownBoard_Season, 0);
        case RENOWN_RANK_KEY_CAREER: ShowRenownBoard(client, RenownBoard_Career, 0);
        case RENOWN_RANK_KEY_TELL: TellRenownRank(client);
        case RENOWN_PANEL_KEY_BACK: ShowRenownRanksMenu(client);
    }
    return 0;
}

void TellRenownRank(int client)
{
    int place = GetRenownBoardPlace(RenownBoard_Season, client);
    if (place < 1)
    {
        return;
    }
    int user = GetClientUserId(client);
    float now = GetEngineTime();
    if (g_RenownRankTellUser[client] == user && now - g_RenownRankTellAt[client] < RENOWN_RANK_TELL_GAP)
    {
        int wait = RoundToCeil(RENOWN_RANK_TELL_GAP - (now - g_RenownRankTellAt[client]));
        RenownChat(client, "{error}Wait %d second%s{reset} to tell everyone again", wait, wait == 1 ? "" : "s");
        return;
    }
    g_RenownRankTellUser[client] = user;
    g_RenownRankTellAt[client] = now;
    char name[MAX_NAME_LENGTH];
    GetClientName(client, name, sizeof(name));
    RenownChatAll("{value}%s{reset}: season place {value}%d{reset} of %d, level {value}%d{reset}", name, place, g_RenownBoardCount[view_as<int>(RenownBoard_Season)], GetSeasonLevel(client));
}
