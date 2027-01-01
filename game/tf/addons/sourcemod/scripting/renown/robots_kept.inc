#if defined _RENOWN_ROBOTS_KEPT_INCLUDED
    #endinput
#endif
#define _RENOWN_ROBOTS_KEPT_INCLUDED

// Robots: the last reports of mercs who left, kept until the API has them.
//
// A merc who is here keeps a report that got no answer in their own slot
// (robots_report.inc). The slot of a merc who leaves is emptied, so their
// report waits in this list and goes out again with the others: at each
// wave's end, the regular sync and the map's end. It keeps its batch name, so
// the API counts it once, also when only the answer was lost.
//
// The list is in memory: it outlives a map change, not a plugin reload.
// Included from robots_report.inc.

#if defined _ripext_included_
// Two reports for each of the 32 mercs of a full Expedition, and some who
// left before.
#define RENOWN_ROBOT_KEPT_MAX 80
// A report with no answer after this long goes out again.
#define RENOWN_ROBOT_KEPT_ANSWER_SECONDS 60

enum struct RenownKeptRobotReport
{
    JSONObject payload; // null: free
    int number;         // names the report to its answer; a lower one is older
    int sentAt;         // Unix time it went out, 0 when no answer is due
    int tries;          // times it went out
}

RenownKeptRobotReport g_RenownKeptRobots[RENOWN_ROBOT_KEPT_MAX];
int g_RenownKeptRobotNumber;

int FindRenownKeptRobotReport(int number)
{
    for (int slot = 0; slot < RENOWN_ROBOT_KEPT_MAX; slot++)
    {
        if (g_RenownKeptRobots[slot].payload != null && g_RenownKeptRobots[slot].number == number)
        {
            return slot;
        }
    }
    return -1;
}

void DropRenownKeptRobotReport(int slot)
{
    delete g_RenownKeptRobots[slot].payload;
    g_RenownKeptRobots[slot].payload = null;
}

// Keeps the report and closes it later. Returns its place: a free one, or
// the oldest report's when the list is full.
int KeepRenownRobotReport(JSONObject payload)
{
    int place = 0;
    for (int slot = 0; slot < RENOWN_ROBOT_KEPT_MAX; slot++)
    {
        if (g_RenownKeptRobots[slot].payload == null)
        {
            place = slot;
            break;
        }
        if (g_RenownKeptRobots[slot].number < g_RenownKeptRobots[place].number)
        {
            place = slot;
        }
    }
    if (g_RenownKeptRobots[place].payload != null)
    {
        LogMessage("Renown keeps at most %d robot reports of mercs who left; the oldest is dropped", RENOWN_ROBOT_KEPT_MAX);
        DropRenownKeptRobotReport(place);
    }
    g_RenownKeptRobotNumber++;
    g_RenownKeptRobots[place].payload = payload;
    g_RenownKeptRobots[place].number = g_RenownKeptRobotNumber;
    g_RenownKeptRobots[place].sentAt = 0;
    g_RenownKeptRobots[place].tries = 0;
    return place;
}

bool IsRenownKeptRobotReportDue(int slot, int now)
{
    if (g_RenownKeptRobots[slot].payload == null)
    {
        return false;
    }
    int sentAt = g_RenownKeptRobots[slot].sentAt;
    return sentAt == 0 || now - sentAt >= RENOWN_ROBOT_KEPT_ANSWER_SECONDS;
}

void PostRenownKeptRobotReport(int slot, const char[] url, const char[] token)
{
    // The API takes a report for 5 minutes after its time.
    g_RenownKeptRobots[slot].payload.SetString("syncedAt", GetIsoTimestamp());
    g_RenownKeptRobots[slot].sentAt = GetTime();
    g_RenownKeptRobots[slot].tries++;
    HTTPRequest request = NewRenownServerRequest(url, token);
    request.Post(g_RenownKeptRobots[slot].payload, OnRenownKeptRobotReportResponse, g_RenownKeptRobots[slot].number);
}

void SendRenownKeptRobotReports()
{
    int now = GetTime();
    if (g_CvarRobotLog == null || !GetConVarBool(g_CvarRobotLog) || now < g_RobotMutedUntil)
    {
        return;
    }
    char url[256], token[256], serverId[64];
    if (!GetRenownServerEndpoint("/server-robots", url, sizeof(url), token, sizeof(token), serverId, sizeof(serverId)))
    {
        return;
    }
    for (int slot = 0; slot < RENOWN_ROBOT_KEPT_MAX; slot++)
    {
        if (IsRenownKeptRobotReportDue(slot, now))
        {
            PostRenownKeptRobotReport(slot, url, token);
        }
    }
}

public void OnRenownKeptRobotReportResponse(HTTPResponse response, any number)
{
    AnswerRenownKeptRobotReport(number, view_as<int>(response.Status), GetTime());
}

// An answer to a kept report. Taken or refused, the report is done; after
// anything else it waits for the next time reports go out.
void AnswerRenownKeptRobotReport(int number, int status, int now)
{
    bool muted = MuteRenownRobotReports(status, now);
    int slot = FindRenownKeptRobotReport(number);
    if (slot == -1)
    {
        return;
    }
    if (status >= 200 && status < 300)
    {
        if (g_RenownKeptRobots[slot].tries > 1)
        {
            LogMessage("Renown robot report of a merc who left was taken at try %d", g_RenownKeptRobots[slot].tries);
        }
        DropRenownKeptRobotReport(slot);
        return;
    }
    g_RenownKeptRobots[slot].sentAt = 0;
    if (muted)
    {
        return;
    }
    // Some ask for another try, as 409 on a workshop mission's map does; any
    // other 4xx stays a refusal.
    bool refused = status >= 400 && status < 500 && !IsRenownApiLaterStatus(status);
    if (refused)
    {
        DropRenownKeptRobotReport(slot);
    }
    if (now - g_RobotErrorLoggedAt >= 60)
    {
        g_RobotErrorLoggedAt = now;
        LogError("Renown robot report of a merc who left failed with HTTP status %d%s", status, refused ? "; the report is dropped" : "; it is sent again later");
    }
}
#endif

#if defined RENOWN_TESTS
#include <testing>

// Reports of mercs who left: kept until the API takes or refuses them. The
// answers are made up; nothing is sent.
public void RenownTest_RobotReportsKept()
{
#if defined _ripext_included_
    int savedMuted = g_RobotMutedUntil;
    int savedLogged = g_RobotErrorLoggedAt;
    int waiting = 0;
    for (int slot = 0; slot < RENOWN_ROBOT_KEPT_MAX; slot++)
    {
        if (g_RenownKeptRobots[slot].payload != null)
        {
            waiting++;
        }
    }
    // As if an error was just logged: the made-up ones stay out of the log.
    int now = GetTime();
    g_RobotErrorLoggedAt = now;

    JSONObject report = new JSONObject();
    report.SetString("batch", "1-2-3");
    int slot = KeepRenownRobotReport(report);
    int number = g_RenownKeptRobots[slot].number;
    bool dueAtOnce = IsRenownKeptRobotReportDue(slot, now);
    g_RenownKeptRobots[slot].sentAt = now;
    bool dueWhileOut = IsRenownKeptRobotReportDue(slot, now + RENOWN_ROBOT_KEPT_ANSWER_SECONDS - 1);
    bool dueUnanswered = IsRenownKeptRobotReportDue(slot, now + RENOWN_ROBOT_KEPT_ANSWER_SECONDS);
    AnswerRenownKeptRobotReport(number, 502, now);
    bool keptOnError = FindRenownKeptRobotReport(number) == slot && IsRenownKeptRobotReportDue(slot, now);
    AnswerRenownKeptRobotReport(number, 0, now);
    AnswerRenownKeptRobotReport(number, 409, now);
    bool keptOnWorkshop = FindRenownKeptRobotReport(number) == slot && IsRenownKeptRobotReportDue(slot, now);
    AnswerRenownKeptRobotReport(number, 404, now);
    bool muted = g_RobotMutedUntil > now;
    bool keptWhileMuted = FindRenownKeptRobotReport(number) == slot;
    char batch[16];
    if (keptWhileMuted)
    {
        g_RenownKeptRobots[slot].payload.GetString("batch", batch, sizeof(batch));
    }
    AnswerRenownKeptRobotReport(number, 200, now);
    bool taken = FindRenownKeptRobotReport(number) == -1;

    int refusedNumber = g_RenownKeptRobots[KeepRenownRobotReport(new JSONObject())].number;
    AnswerRenownKeptRobotReport(refusedNumber, 400, now);
    bool refused = FindRenownKeptRobotReport(refusedNumber) == -1;

    // Only in an empty list, so no real report gives way to the test's.
    bool oldestGone = true;
    bool restStays = true;
    bool fullSquadStays = true;
    if (waiting == 0)
    {
        // 32 mercs of a full Expedition leave at once, each with two reports.
        int first = g_RenownKeptRobotNumber + 1;
        for (int kept = 0; kept < 64; kept++)
        {
            KeepRenownRobotReport(new JSONObject());
        }
        for (int kept = 0; kept < 64; kept++)
        {
            int place = FindRenownKeptRobotReport(first + kept);
            if (place == -1)
            {
                fullSquadStays = false;
                continue;
            }
            DropRenownKeptRobotReport(place);
        }

        first = g_RenownKeptRobotNumber + 1;
        for (int kept = 0; kept <= RENOWN_ROBOT_KEPT_MAX; kept++)
        {
            KeepRenownRobotReport(new JSONObject());
        }
        oldestGone = FindRenownKeptRobotReport(first) == -1;
        for (int kept = 1; kept <= RENOWN_ROBOT_KEPT_MAX; kept++)
        {
            int place = FindRenownKeptRobotReport(first + kept);
            if (place == -1)
            {
                restStays = false;
                continue;
            }
            DropRenownKeptRobotReport(place);
        }
    }
    g_RobotMutedUntil = savedMuted;
    g_RobotErrorLoggedAt = savedLogged;

    AssertTrue("a kept report can go out at once", dueAtOnce);
    AssertFalse("it does not go twice while its answer is due", dueWhileOut);
    AssertTrue("with no answer it goes again", dueUnanswered);
    AssertTrue("after an error it waits for the next reports", keptOnError);
    AssertTrue("on a workshop mission it waits for the next map", keptOnWorkshop);
    AssertTrue("an API without the endpoint is left alone", muted);
    AssertTrue("and the report stays", keptWhileMuted);
    AssertStrEq("under the same batch name", batch, "1-2-3");
    AssertTrue("a report the API took is done", taken);
    AssertTrue("a refused report is not sent again", refused);
    AssertTrue("two reports of each of 32 mercs stay", fullSquadStays);
    AssertTrue("a full list lets the oldest go", oldestGone);
    AssertTrue("and keeps the others", restStays);
#endif
}
#endif
