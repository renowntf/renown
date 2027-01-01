#if defined _RENOWN_HTTP_INCLUDED
    #endinput
#endif
#define _RENOWN_HTTP_INCLUDED

// Shared setup for calls to the Renown API: the public base URL, the server
// endpoints that sit next to server-sync, and the headers each kind of call
// sends. Every feature builds its requests here instead of on its own.
// Included once from renown.sp, right after common.inc.

// A server endpoint: renown_sync_url with "/server-sync" swapped for
// endpoint (pass "/server-sync" for the sync itself), plus the sync token and
// renown_server_id. False when the URL or the token is empty; a caller that
// needs the server id checks it itself.
bool GetRenownServerEndpoint(const char[] endpoint, char[] url, int urlLength, char[] token, int tokenLength, char[] serverId, int serverIdLength)
{
    GetConVarString(g_CvarSyncUrl, url, urlLength);
    GetConVarString(g_CvarSyncToken, token, tokenLength);
    GetConVarString(g_CvarServerId, serverId, serverIdLength);
    if (url[0] == '\0' || token[0] == '\0')
    {
        return false;
    }
    ReplaceString(url, urlLength, "/server-sync", endpoint, false);
    return true;
}

// Spaces and trailing slashes removed. False when nothing is left.
bool TrimRenownUrl(char[] url)
{
    TrimString(url);
    int length = strlen(url);
    while (length > 0 && url[length - 1] == '/')
    {
        url[--length] = '\0';
    }
    return length > 0;
}

// The public portal (renown_motd_url, trimmed), or the default site when
// the cvar is empty.
void GetRenownPortalUrl(char[] url, int maxlen)
{
    GetConVarString(g_CvarPublicMotdUrl, url, maxlen);
    if (!TrimRenownUrl(url))
    {
        strcopy(url, maxlen, RENOWN_WEB_URL);
    }
}

// The API restarts for a deploy now and then. For up to a minute it does
// not answer, or the proxy in front of it answers 404 (plain text, not the
// API's own JSON), 500, 502, 503 or 504. A call that meets that tries again by
// itself, waiting longer each time, and logs nothing; only an outage longer
// than the grace is logged, once: "the Renown API was unreachable for N s"
// (#265). staff_sync.smx keeps its own copy (staff_sync/api_outage.inc).
#define RENOWN_API_GRACE_SECONDS 60
#define RENOWN_API_RETRY_MAX 30.0

// A server report that is not taken now, but can be later as it is: no answer,
// the API away behind its proxy, too busy, or 409, which is every report while
// the server is on a workshop mission (workshop-run-guard.ts). 500 and 503 are
// not here: a report the API fails on each time answers those too.
stock bool IsRenownApiLaterStatus(int status)
{
    switch (status)
    {
        case 0, 408, 409, 429, 502, 504:
        {
            return true;
        }
    }
    return false;
}

// One caller's view of an API outage.
enum struct RenownApiOutage
{
    int since;   // Unix time of the first failure in a row, 0 while the API answers
    int last;    // Unix time of the latest failure
    int tries;   // failures in a row
    bool logged; // this outage was logged
}

// What an API restart looks like: no answer (0), a 404 that is not the
// API's own JSON answer, or 500, 502, 503, 504.
stock bool IsRenownApiRestartStatus(int status, bool json)
{
    switch (status)
    {
        case 0, 500, 502, 503, 504:
        {
            return true;
        }
        case 404:
        {
            return !json;
        }
    }
    return false;
}

// A failed call that looks like a restart. Answers the seconds the API has
// been out once that is longer than the grace and was not logged yet, else
// 0. A failure long after the last one starts a new outage.
stock int NoteRenownApiFailure(RenownApiOutage outage, int now)
{
    if (outage.since == 0 || now < outage.last || now - outage.last > RENOWN_API_GRACE_SECONDS)
    {
        outage.since = now;
        outage.tries = 0;
        outage.logged = false;
    }
    outage.last = now;
    outage.tries++;
    int down = now - outage.since;
    if (outage.logged || down < RENOWN_API_GRACE_SECONDS)
    {
        return 0;
    }
    outage.logged = true;
    return down;
}

// True while the outage may still be a deploy.
stock bool IsRenownApiInGrace(RenownApiOutage outage, int now)
{
    return outage.since > 0 && now - outage.since < RENOWN_API_GRACE_SECONDS;
}

// Seconds the API has been out, 0 while it answers.
stock int GetRenownApiOutageSeconds(RenownApiOutage outage, int now)
{
    return outage.since > 0 && now > outage.since ? now - outage.since : 0;
}

// The API answered: the outage is over. Answers how long it lasted when it
// was logged, so the caller can say the API is back, else 0.
stock int NoteRenownApiAnswer(RenownApiOutage outage, int now)
{
    int down = outage.logged ? GetRenownApiOutageSeconds(outage, now) : 0;
    outage.since = 0;
    outage.last = 0;
    outage.tries = 0;
    outage.logged = false;
    return down;
}

// Seconds until the next try: 2, 4, 8, 16, then 30.
stock float GetRenownApiRetryDelay(RenownApiOutage outage)
{
    int tries = outage.tries < 1 ? 1 : (outage.tries > 5 ? 5 : outage.tries);
    float delay = float(1 << tries);
    return delay > RENOWN_API_RETRY_MAX ? RENOWN_API_RETRY_MAX : delay;
}

#if defined _ripext_included_
// renown_api_url, trimmed. False when empty.
bool GetRenownApiBase(char[] base, int maxlen)
{
    GetConVarString(g_CvarApiUrl, base, maxlen);
    return TrimRenownUrl(base);
}

// A call that wants a JSON answer, with the short timeouts the reads use.
// token: also sends the server's sync token.
HTTPRequest NewRenownJsonRequest(const char[] url, const char[] token = "")
{
    HTTPRequest request = new HTTPRequest(url);
    if (token[0] != '\0')
    {
        request.SetHeader("Authorization", "Bearer %s", token);
    }
    request.SetHeader("Accept", "application/json");
    request.ConnectTimeout = 5;
    request.Timeout = 10;
    return request;
}

// A call with the server's sync token. jsonBody: it posts a JSON body.
HTTPRequest NewRenownServerRequest(const char[] url, const char[] token, bool jsonBody = true)
{
    HTTPRequest request = new HTTPRequest(url);
    request.SetHeader("Authorization", "Bearer %s", token);
    if (jsonBody)
    {
        request.SetHeader("Content-Type", "application/json");
    }
    return request;
}

// The failed answer looks like an API restart (see the grace above).
bool IsRenownApiRestarting(HTTPResponse response)
{
    int status = view_as<int>(response.Status);
    char contentType[96];
    return IsRenownApiRestartStatus(status, status == 404 && IsRenownJsonContent(response, contentType, sizeof(contentType)));
}

// A failed call: true when it looks like an API restart, which the caller
// tries again quietly; logged here once it outlasts the grace. False for any
// other failure, which the caller logs itself.
bool NoteRenownApiRestart(RenownApiOutage outage, HTTPResponse response, const char[] call)
{
    if (!IsRenownApiRestarting(response))
    {
        return false;
    }
    int down = NoteRenownApiFailure(outage, GetTime());
    if (down > 0)
    {
        LogError("the Renown API was unreachable for %d s (%s, HTTP %d); trying again until it answers", down, call, response.Status);
    }
    return true;
}

// The call worked: says so when its outage was logged.
void NoteRenownApiBack(RenownApiOutage outage, const char[] call)
{
    int down = NoteRenownApiAnswer(outage, GetTime());
    if (down > 0)
    {
        LogMessage("the Renown API answers again after %d s (%s)", down, call);
    }
}

// Any 2xx answer.
bool IsRenownHttpSuccess(HTTPResponse response)
{
    return response.Status >= HTTPStatus_OK && response.Status < HTTPStatus_MultipleChoices;
}

// A Unix time in UTC as ISO 8601, for the time fields of a payload.
// FormatTime prints local time, so the offset is measured first.
void FormatRenownIsoTime(int unixTime, char[] buffer, int maxlen)
{
    char localTimestamp[32];
    int now = GetTime();
    FormatTime(localTimestamp, sizeof(localTimestamp), "%Y-%m-%dT%H:%M:%S", now);
    int localAsUtc = ParseTime(localTimestamp, "%Y-%m-%dT%H:%M:%S");
    int offset = localAsUtc > 0 ? localAsUtc - now : 0;
    FormatTime(buffer, maxlen, "%Y-%m-%dT%H:%M:%SZ", unixTime - offset);
}

// Now, the same way.
char[] GetIsoTimestamp()
{
    static char timestamp[32];
    FormatRenownIsoTime(GetTime(), timestamp, sizeof(timestamp));
    return timestamp;
}
#endif
