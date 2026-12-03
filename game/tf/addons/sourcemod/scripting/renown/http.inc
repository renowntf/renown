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
