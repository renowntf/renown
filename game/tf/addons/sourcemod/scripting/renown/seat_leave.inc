#if defined _RENOWN_SEAT_LEAVE_INCLUDED
    #endinput
#endif
#define _RENOWN_SEAT_LEAVE_INCLUDED

// Why a squad run's seat opened, and the leaver report to the API
// (shorthanded.inc holds the seats). "afk" for a merc still on the server,
// "crash" for one whose connection timed out, which costs nothing, else
// "left". A reported merc who is back on the team in the same run takes the
// leave back once ("back").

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
    JSONObject payload = new JSONObject();
    payload.SetString("reason", reason);
    payload.SetString("runId", runId);
    payload.SetString("serverId", serverId);
    payload.SetString("steamId", steamId);
    HTTPRequest request = NewRenownServerRequest(url, token);
    request.Post(payload, OnRenownLeaverResponse, 0);
    delete payload;
}

public void OnRenownLeaverResponse(HTTPResponse response, any value)
{
    if (!IsRenownHttpSuccess(response))
    {
        LogError("Renown leaver report failed with HTTP status %d", response.Status);
        return;
    }
    LogMessage("Renown leaver report answered HTTP %d", response.Status);
}
#else
void ReportRenownLeaver(const char[] steamId, const char[] reason)
{
}
#endif
