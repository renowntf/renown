#if defined _RENOWN_SEAT_LEAVE_INCLUDED
    #endinput
#endif
#define _RENOWN_SEAT_LEAVE_INCLUDED

// Why a squad run's seat opened, and the leaver report to the API
// (shorthanded.inc holds the seats). "afk" for a merc still on the server,
// "crash" for one whose connection timed out, which costs nothing, else
// "left". A reported merc who is back on the team in the same run takes the
// leave back once ("back"). Reports go one at a time, in order: one the API
// does not take because it restarts is sent again, also after a map change.

// Steam IDs reported as leavers this run, until they are back on the team.
StringMap g_SeatLeavers;

// A disconnect reason of a lost connection: the game crashed or the network
// went, which is no offence. TF2 says "... timed out" for it.
bool IsRenownCrashReason(const char[] reason)
{
    return StrContains(reason, "timed out", false) != -1;
}

// Why a seat opened, as the API takes it: "afk" for a merc still on the
// server, "crash" for one whose connection timed out, else "left".
void GetRenownSeatLeaveReason(bool connected, bool crashed, char[] reason, int maxlen)
{
    strcopy(reason, maxlen, connected ? "afk" : (crashed ? "crash" : "left"));
}

// The leavers reported this run start afresh: a map start, a run's end.
void ClearRenownSeatLeavers()
{
    if (g_SeatLeavers != null)
    {
        g_SeatLeavers.Clear();
    }
}

void RememberRenownSeatLeaver(const char[] steamId)
{
    if (g_SeatLeavers == null)
    {
        g_SeatLeavers = new StringMap();
    }
    g_SeatLeavers.SetValue(steamId, true);
}

// True once for a merc reported as a leaver this run, who is back now.
bool TakeBackRenownSeatLeave(const char[] steamId)
{
    return g_SeatLeavers != null && g_SeatLeavers.Remove(steamId);
}

#if defined _ripext_included_
#define RENOWN_LEAVER_UNSENT_MAX 32
// Older than this, a report is not worth sending any more.
#define RENOWN_LEAVER_AGAIN_SECONDS 600

enum struct RenownLeaverReport
{
    char steamId[32];
    char reason[16];
    char runId[72];   // the run it was about, which may be over when it goes
    int since;
}

// Reports the API has not taken yet, the oldest first: a "back" must never
// arrive before its "left".
ArrayList g_LeaverUnsent;
// The oldest one is on its way, or waits for its next try.
bool g_LeaverBusy;
RenownApiOutage g_LeaverOutage;

// False when the list is full.
bool KeepRenownLeaverReport(const char[] steamId, const char[] reason, const char[] runId, int now)
{
    if (g_LeaverUnsent == null)
    {
        g_LeaverUnsent = new ArrayList(sizeof(RenownLeaverReport));
    }
    if (g_LeaverUnsent.Length >= RENOWN_LEAVER_UNSENT_MAX)
    {
        return false;
    }
    RenownLeaverReport report;
    strcopy(report.steamId, sizeof(report.steamId), steamId);
    strcopy(report.reason, sizeof(report.reason), reason);
    strcopy(report.runId, sizeof(report.runId), runId);
    report.since = now;
    g_LeaverUnsent.PushArray(report, sizeof(report));
    return true;
}

// The oldest report still worth sending; drops the ones that are too old.
bool GetRenownLeaverReport(RenownLeaverReport report, int now)
{
    while (g_LeaverUnsent != null && g_LeaverUnsent.Length > 0)
    {
        g_LeaverUnsent.GetArray(0, report, sizeof(report));
        if (now - report.since <= RENOWN_LEAVER_AGAIN_SECONDS)
        {
            return true;
        }
        g_LeaverUnsent.Erase(0);
    }
    return false;
}

// Tells the API a merc left the run; it counts once per run.
void ReportRenownLeaver(const char[] steamId, const char[] reason)
{
    if (IsRenownPlayerMissionMap())
    {
        // Leaving a workshop mission costs nobody anything.
        return;
    }
    char url[256], token[256], serverId[64], runId[72];
    if (!GetRenownServerEndpoint("/server-leaver", url, sizeof(url), token, sizeof(token), serverId, sizeof(serverId)) || serverId[0] == '\0')
    {
        return;
    }
    GetRenownApiRunId(runId, sizeof(runId));
    if (runId[0] == '\0')
    {
        return;
    }
    if (!KeepRenownLeaverReport(steamId, reason, runId, GetTime()))
    {
        LogError("Renown leaver report dropped: %d others wait for the API", RENOWN_LEAVER_UNSENT_MAX);
        return;
    }
    SendRenownLeaverReport();
}

// Sends the oldest report; the next one goes when it is answered.
void SendRenownLeaverReport()
{
    RenownLeaverReport report;
    if (g_LeaverBusy || !GetRenownLeaverReport(report, GetTime()))
    {
        return;
    }
    char url[256], token[256], serverId[64];
    if (!GetRenownServerEndpoint("/server-leaver", url, sizeof(url), token, sizeof(token), serverId, sizeof(serverId)) || serverId[0] == '\0')
    {
        g_LeaverUnsent.Clear();
        return;
    }
    JSONObject payload = new JSONObject();
    payload.SetString("reason", report.reason);
    payload.SetString("runId", report.runId);
    payload.SetString("serverId", serverId);
    payload.SetString("steamId", report.steamId);
    HTTPRequest request = NewRenownServerRequest(url, token);
    g_LeaverBusy = true;
    request.Post(payload, OnRenownLeaverResponse, 0);
    delete payload;
}

public void OnRenownLeaverResponse(HTTPResponse response, any value)
{
    if (NoteRenownApiRestart(g_LeaverOutage, response, "leaver report"))
    {
        // It outlives a map change: the report is about the run it names.
        CreateTimer(GetRenownApiRetryDelay(g_LeaverOutage), Timer_RenownLeaverAgain);
        return;
    }
    NoteRenownApiBack(g_LeaverOutage, "leaver report");
    if (!IsRenownHttpSuccess(response))
    {
        LogError("Renown leaver report failed with HTTP status %d", response.Status);
    }
    else
    {
        LogMessage("Renown leaver report answered HTTP %d", response.Status);
    }
    g_LeaverBusy = false;
    if (g_LeaverUnsent.Length > 0)
    {
        g_LeaverUnsent.Erase(0);
    }
    SendRenownLeaverReport();
}

public Action Timer_RenownLeaverAgain(Handle timer)
{
    g_LeaverBusy = false;
    SendRenownLeaverReport();
    return Plugin_Stop;
}
#else
void ReportRenownLeaver(const char[] steamId, const char[] reason)
{
}
#endif
