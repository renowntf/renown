#if defined _RENOWN_MENU_BOARDS_DATA_INCLUDED
    #endinput
#endif
#define _RENOWN_MENU_BOARDS_DATA_INCLUDED

// Menu: what the boards know. The season board, the career board, one
// nation's board and the nations, as the API last gave them
// (GET /api/renown/leaderboards), plus each merc's records row. Nothing here
// draws; a screen asks, and RedrawRenownRanks (menu_boards.inc) opens it when
// the answer is in.
// Included from menu.inc.

// The API sends the top 50.
#define RENOWN_BOARD_ROWS 50
#define RENOWN_BOARD_PAGE 6
#define RENOWN_NATIONS_MAX 49
// An answer is fresh for this long, and a failure is not asked again sooner
// than that. Seconds.
#define RENOWN_BOARD_FRESH 60.0
#define RENOWN_BOARD_RETRY 10.0
// A request with no answer stops counting as under way.
#define RENOWN_BOARD_WAIT 15.0

enum RenownBoard
{
    RenownBoard_Season = 0,
    RenownBoard_Career,
    RenownBoard_Nation,
    // Not a board of mercs: the list of nations.
    RenownBoard_Nations,
    // The merc's own records row and how many are ranked, per client.
    RenownBoard_Records
};

#define RENOWN_BOARD_COUNT 4

enum struct RenownBoardRow
{
    int rank;
    int level;
    char name[RENOWN_MENU_NAME_BYTES + 4];
    char steamId[24];
}

// One flat table, RENOWN_BOARD_ROWS for each of the three boards.
RenownBoardRow g_RenownBoardRows[RENOWN_BOARD_ROWS * 3];
int g_RenownBoardCount[RENOWN_BOARD_COUNT];
// Engine times: 0.0 is never.
float g_RenownBoardLoadedAt[RENOWN_BOARD_COUNT];
float g_RenownBoardFailedAt[RENOWN_BOARD_COUNT];
float g_RenownBoardAskedAt[RENOWN_BOARD_COUNT];
// The nation the third board holds, "SG".
char g_RenownBoardCountry[4];

enum struct RenownNation
{
    char code[4];
    char name[28];
    int mercs;
}

RenownNation g_RenownNations[RENOWN_NATIONS_MAX];
int g_RenownNationMinMercs;

// Each merc's row of the season's records ranking, by user id.
enum struct RenownRecordsRow
{
    int userId;
    float askedAt;
    float settledAt;
    bool known;
    int place;
    int points;
    char tier[24];
}

RenownRecordsRow g_RenownRecordsRow[MAXPLAYERS + 1];
// How many mercs the season's records ranking holds; 0 is not known.
int g_RenownRecordsRanked;

bool IsRenownBoardFresh(RenownBoard board)
{
    int index = view_as<int>(board);
    return g_RenownBoardLoadedAt[index] > 0.0 && GetEngineTime() - g_RenownBoardLoadedAt[index] < RENOWN_BOARD_FRESH;
}

// Whether asking again now can bring nothing new: fresh, or just failed.
bool IsRenownBoardSettled(RenownBoard board)
{
    int index = view_as<int>(board);
    return IsRenownBoardFresh(board) || (g_RenownBoardFailedAt[index] > 0.0 && GetEngineTime() - g_RenownBoardFailedAt[index] < RENOWN_BOARD_RETRY);
}

// Something to draw, however old.
bool IsRenownBoardLoaded(RenownBoard board)
{
    return g_RenownBoardLoadedAt[view_as<int>(board)] > 0.0;
}

// A board's row by its place in the list, from 0.
void GetRenownBoardRow(RenownBoard board, int row, RenownBoardRow entry)
{
    entry = g_RenownBoardRows[view_as<int>(board) * RENOWN_BOARD_ROWS + row];
}

// The merc's row on a board, or -1.
int FindRenownBoardClient(RenownBoard board, int client)
{
    char steamId[32];
    if (client < 1 || client > MaxClients || !IsClientInGame(client) || IsFakeClient(client) || !GetClientAuthId(client, AuthId_SteamID64, steamId, sizeof(steamId), true))
    {
        return -1;
    }
    int first = view_as<int>(board) * RENOWN_BOARD_ROWS;
    for (int row = 0; row < g_RenownBoardCount[view_as<int>(board)]; row++)
    {
        if (StrEqual(g_RenownBoardRows[first + row].steamId, steamId))
        {
            return row;
        }
    }
    return -1;
}

// The merc's place on a board, or 0 when they are not on it.
int GetRenownBoardPlace(RenownBoard board, int client)
{
    int row = FindRenownBoardClient(board, client);
    return row < 0 ? 0 : g_RenownBoardRows[view_as<int>(board) * RENOWN_BOARD_ROWS + row].rank;
}

// "place 6 of 35", or "place 6 of the top 50" when the board is full: the
// API sends no more than that, so the real total is not known.
void FormatRenownPlace(int place, int total, int cap, char[] buffer, int maxlen)
{
    if (place < 1)
    {
        buffer[0] = '\0';
    }
    else if (cap > 0 && total >= cap)
    {
        FormatEx(buffer, maxlen, "place %d of the top %d", place, cap);
    }
    else if (total >= place)
    {
        FormatEx(buffer, maxlen, "place %d of %d", place, total);
    }
    else
    {
        FormatEx(buffer, maxlen, "place %d", place);
    }
}

int FindRenownNation(const char[] code)
{
    for (int nation = 0; nation < g_RenownBoardCount[view_as<int>(RenownBoard_Nations)]; nation++)
    {
        if (StrEqual(g_RenownNations[nation].code, code, false))
        {
            return nation;
        }
    }
    return -1;
}

// Asks for a board again when the last answer is old. Never waits: the hub
// and the groups draw from what is there.
void WarmRenownBoards()
{
    AskRenownBoard(RenownBoard_Season);
    AskRenownBoard(RenownBoard_Nations);
}

// At map start, so the first hub of the map already knows the places.
void RenownBoardsMapStart()
{
    WarmRenownBoards();
    AskRenownBoard(RenownBoard_Career);
}

// True when an answer is on its way.
bool AskRenownBoard(RenownBoard board, const char[] country = "")
{
#if defined _ripext_included_
    int index = view_as<int>(board);
    float now = GetEngineTime();
    bool sameCountry = board != RenownBoard_Nation || StrEqual(country, g_RenownBoardCountry, false);
    if (sameCountry && IsRenownBoardSettled(board))
    {
        return false;
    }
    if (sameCountry && g_RenownBoardAskedAt[index] > 0.0 && now - g_RenownBoardAskedAt[index] < RENOWN_BOARD_WAIT)
    {
        return true;
    }
    char base[256], url[384];
    if (GetExtensionFileStatus("rip.ext") != 1 || !GetRenownApiBase(base, sizeof(base)))
    {
        g_RenownBoardFailedAt[index] = now;
        return false;
    }
    FormatEx(url, sizeof(url), "%s/api/renown/leaderboards%s", base, board == RenownBoard_Nations ? "/countries" : "");
    HTTPRequest request = NewRenownJsonRequest(url);
    request.AppendQueryParam("scope", "%s", board == RenownBoard_Season ? "season" : "career");
    if (board == RenownBoard_Nation)
    {
        strcopy(g_RenownBoardCountry, sizeof(g_RenownBoardCountry), country);
        g_RenownBoardCount[index] = 0;
        g_RenownBoardLoadedAt[index] = 0.0;
        g_RenownBoardFailedAt[index] = 0.0;
        request.AppendQueryParam("country", "%s", country);
    }
    g_RenownBoardAskedAt[index] = now;
    request.Get(OnRenownBoardResponse, index | (board == RenownBoard_Nation ? PackRenownCountry(country) : 0));
    return true;
#else
    #pragma unused country
    g_RenownBoardFailedAt[view_as<int>(board)] = GetEngineTime();
    return false;
#endif
}

// The two letters of a country above the board's number, so an answer for a
// nation nobody looks at any more is told apart.
stock int PackRenownCountry(const char[] country)
{
    if (country[0] == '\0')
    {
        return 0;
    }
    int first = country[0];
    int second = country[1];
    return (first << 8) | (second << 16);
}

#if defined _ripext_included_
public void OnRenownBoardResponse(HTTPResponse response, any value, const char[] error)
{
    int index = value & 0xFF;
    RenownBoard board = view_as<RenownBoard>(index);
    if (board == RenownBoard_Nation && (value & ~0xFF) != PackRenownCountry(g_RenownBoardCountry))
    {
        return;
    }
    g_RenownBoardAskedAt[index] = 0.0;
    JSONObject root = response.Status == HTTPStatus_OK ? ReadRenownTimerJson(response) : null;
    JSONArray rows = root != null ? GetRenownJsonList(root, board == RenownBoard_Nations ? "nations" : "entries") : null;
    if (rows == null)
    {
        g_RenownBoardFailedAt[index] = GetEngineTime();
        RenownTrace("board_failed", "board=%d status=%d", index, response.Status);
    }
    else
    {
        g_RenownBoardLoadedAt[index] = GetEngineTime();
        g_RenownBoardFailedAt[index] = 0.0;
        if (board == RenownBoard_Nations)
        {
            g_RenownNationMinMercs = ReadRenownJsonInt(root, "minMercs", 0);
            ReadRenownNations(rows);
        }
        else
        {
            ReadRenownBoardRows(board, rows);
        }
        delete rows;
    }
    RedrawRenownRanks(board);
}

void ReadRenownBoardRows(RenownBoard board, JSONArray rows)
{
    int first = view_as<int>(board) * RENOWN_BOARD_ROWS;
    int count = 0;
    char name[MAX_NAME_LENGTH];
    for (int index = 0; index < rows.Length && count < RENOWN_BOARD_ROWS; index++)
    {
        JSONObject row = rows.IsNull(index) ? null : view_as<JSONObject>(rows.Get(index));
        if (row == null)
        {
            continue;
        }
        RenownBoardRow entry;
        entry.rank = ReadRenownJsonInt(row, "rank", index + 1);
        entry.level = ReadRenownJsonInt(row, "value", 1);
        ReadRenownJsonString(row, "steamId", entry.steamId, sizeof(entry.steamId));
        ReadRenownJsonString(row, "displayName", name, sizeof(name));
        delete row;
        FixRenownApiName(name, sizeof(name), entry.steamId);
        CutRenownMenuName(name, entry.name, sizeof(entry.name));
        g_RenownBoardRows[first + count] = entry;
        count++;
    }
    g_RenownBoardCount[view_as<int>(board)] = count;
}

void ReadRenownNations(JSONArray rows)
{
    int count = 0;
    char name[64];
    for (int index = 0; index < rows.Length && count < RENOWN_NATIONS_MAX; index++)
    {
        JSONObject row = rows.IsNull(index) ? null : view_as<JSONObject>(rows.Get(index));
        if (row == null)
        {
            continue;
        }
        RenownNation nation;
        nation.mercs = ReadRenownJsonInt(row, "mercs", 0);
        bool named = ReadRenownJsonString(row, "country", nation.code, sizeof(nation.code)) && ReadRenownJsonString(row, "name", name, sizeof(name));
        delete row;
        if (!named)
        {
            continue;
        }
        CutRenownMenuName(name, nation.name, sizeof(nation.name), 24, 24);
        g_RenownNations[count] = nation;
        count++;
    }
    g_RenownBoardCount[view_as<int>(RenownBoard_Nations)] = count;
}
#endif

// ---- The merc's records row ---------------------------------------------------

bool IsRenownRecordsRowSettled(int client)
{
    RenownRecordsRow row;
    row = g_RenownRecordsRow[client];
    return row.userId == GetClientUserId(client) && row.settledAt > 0.0 && GetEngineTime() - row.settledAt < (row.known ? RENOWN_BOARD_FRESH : RENOWN_BOARD_RETRY);
}

// True when an answer is on its way. The row and how many are ranked are two
// requests; the count is only a nicer line, so nothing waits for it.
bool AskRenownRecordsRow(int client)
{
    if (IsRenownRecordsRowSettled(client))
    {
        return false;
    }
    int userId = GetClientUserId(client);
    float now = GetEngineTime();
    if (g_RenownRecordsRow[client].userId == userId && g_RenownRecordsRow[client].askedAt > 0.0 && now - g_RenownRecordsRow[client].askedAt < RENOWN_BOARD_WAIT)
    {
        return true;
    }
    g_RenownRecordsRow[client].userId = userId;
    g_RenownRecordsRow[client].askedAt = 0.0;
    g_RenownRecordsRow[client].settledAt = now;
    g_RenownRecordsRow[client].known = false;
#if defined _ripext_included_
    char steamId[32], endpoint[64];
    if (!GetClientAuthId(client, AuthId_SteamID64, steamId, sizeof(steamId), true))
    {
        return false;
    }
    FormatEx(endpoint, sizeof(endpoint), "players/%s", steamId);
    HTTPRequest request = NewRenownTimerRequest(endpoint);
    if (request == null)
    {
        return false;
    }
    g_RenownRecordsRow[client].askedAt = now;
    g_RenownRecordsRow[client].settledAt = 0.0;
    request.Get(OnRenownRecordsRowResponse, userId);
    HTTPRequest total = NewRenownTimerRequest("ranking");
    if (total != null)
    {
        total.AppendQueryParam("period", "season");
        total.AppendQueryParam("limit", "1");
        total.Get(OnRenownRecordsRankedResponse, 0);
    }
    return true;
#else
    return false;
#endif
}

#if defined _ripext_included_
public void OnRenownRecordsRankedResponse(HTTPResponse response, any value, const char[] error)
{
    JSONObject root = response.Status == HTTPStatus_OK ? ReadRenownTimerJson(response) : null;
    if (root != null)
    {
        g_RenownRecordsRanked = ReadRenownJsonInt(root, "ranked", 0);
    }
}

public void OnRenownRecordsRowResponse(HTTPResponse response, any userId, const char[] error)
{
    int client = GetClientOfUserId(userId);
    if (client == 0 || !IsClientInGame(client))
    {
        return;
    }
    RenownRecordsRow row;
    row.userId = userId;
    row.settledAt = GetEngineTime();
    // No timed run at all is an answer too.
    if (response.Status == HTTPStatus_NotFound)
    {
        row.known = true;
    }
    else if (response.Status == HTTPStatus_OK)
    {
        JSONObject root = ReadRenownTimerJson(response);
        if (root != null)
        {
            int records, runs;
            row.known = true;
            if (!ReadRenownTimerRankingRow(root, "seasonRanking", row.place, row.points, records, runs, row.tier, sizeof(row.tier)))
            {
                row.place = 0;
            }
        }
    }
    g_RenownRecordsRow[client] = row;
    RedrawRenownRanks(RenownBoard_Records);
}
#endif
