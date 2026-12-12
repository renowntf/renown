#if defined _RENOWN_MOTD_INCLUDED
    #endinput
#endif
#define _RENOWN_MOTD_INCLUDED

// The renown.tf portal in the in-game MOTD window. With REST in Pawn the
// server first asks the API for a one-time ticket that signs the merc in as
// their own Steam account; without it, or when that fails, the public portal
// opens instead.

void ShowRenownMotd(int client, const char[] url)
{
    if (client < 1 || client > MaxClients || !IsClientInGame(client) || url[0] == '\0')
    {
        return;
    }

    KeyValues data = new KeyValues("data");
    data.SetString("cmd", "closed_htmlpage");
    data.SetString("msg", "renown.tf");
    data.SetString("title", url);
    data.SetNum("type", MOTDPANEL_TYPE_URL);
    data.SetNum("customsvr", 1);
    ShowVGUIPanel(client, "info", data, true);
    delete data;
}

// Without a ticket: the Gauntlet's pick menu while a pick waits, the public
// end screen while one is open for the merc, else the public portal.
void ShowRenownMotdFallback(int client)
{
    // The Gauntlet's pick page falls back to its menu (gauntlet_menu.inc).
    if (TakeRenownGauntletMotdFailure(client))
    {
        return;
    }
    if (IsRenownEndScreenOpen(client))
    {
        ShowRenownPublicEndScreen(client);
        return;
    }
    ShowRenownPublicPortal(client);
}

void ShowRenownPublicPortal(int client)
{
    char publicUrl[256];
    GetConVarString(g_CvarPublicMotdUrl, publicUrl, sizeof(publicUrl));
    ShowRenownMotd(client, publicUrl);
}

// The MOTD flow that sm_renown used to run, plus a chat line for players who
// have the HTML MOTD turned off and would otherwise see nothing happen.
void OpenRenownPortal(int client)
{
    if (!IsRenownPlayer(client))
    {
        return;
    }
    char publicUrl[256];
    GetConVarString(g_CvarPublicMotdUrl, publicUrl, sizeof(publicUrl));
#if defined _ripext_included_
    RequestMotdTicket(client);
#else
    ShowRenownMotd(client, publicUrl);
#endif
    if (publicUrl[0] != '\0')
    {
        char link[256];
        FormatRenownAdvertLink(publicUrl, link, sizeof(link));
        RenownChat(client, "If nothing opens, go to {cmd}%s{reset}", link);
    }
}

#if defined _ripext_included_
// The signed-in portal.
void RequestMotdTicket(int client)
{
    RequestRenownMotdTicket(client, "/api/renown/motd-ticket", "", "");
}

// The match page (end screen) of a run, signed in (end_screen.inc).
void RequestRenownMatchMOTD(int client, const char[] runId)
{
    if (!IsRenownPlayer(client) || runId[0] == '\0')
    {
        return;
    }
    // The same route as the portal. It used to be "/motd-ticket", which with
    // the default renown_api_url posted to <api>/motd-ticket, a 404, so the
    // end screen always fell back to the plain portal.
    RequestRenownMotdTicket(client, "/api/renown/motd-ticket", "match", runId);
}

// Asks for a ticket at renown_api_url + path (a URL that already ends in the
// server-sync route has that swapped for path instead). purpose: "" for the
// portal, "match" for a run's match page, with that run's id.
void RequestRenownMotdTicket(int client, const char[] path, const char[] purpose, const char[] runId)
{
    char url[256], token[256], serverId[64], steamId[32];
    GetConVarString(g_CvarApiUrl, url, sizeof(url));
    GetConVarString(g_CvarSyncToken, token, sizeof(token));
    GetConVarString(g_CvarServerId, serverId, sizeof(serverId));
    if (!GetClientAuthId(client, AuthId_SteamID64, steamId, sizeof(steamId), true) || url[0] == '\0' || token[0] == '\0')
    {
        ShowRenownMotdFallback(client);
        return;
    }
    char syncPath[64];
    strcopy(syncPath, sizeof(syncPath), path);
    ReplaceString(syncPath, sizeof(syncPath), "/motd-ticket", "/server-sync", false);
    ReplaceString(url, sizeof(url), syncPath, path, false);
    if (StrContains(url, path, false) == -1)
    {
        StrCat(url, sizeof(url), path);
    }
    JSONObject body = new JSONObject();
    if (purpose[0] != '\0')
    {
        body.SetString("purpose", purpose);
        body.SetString("runId", runId);
    }
    body.SetString("serverId", serverId);
    body.SetString("steamId", steamId);
    HTTPRequest request = NewRenownServerRequest(url, token);
    request.Post(body, OnRenownMotdTicketResponse, GetClientUserId(client));
    delete body;
}

public void OnRenownMotdTicketResponse(HTTPResponse response, any userId)
{
    // The ticket signs its holder in as the Steam account that asked for it.
    // A client slot can change hands while the request is in flight, so the
    // answer is matched to the player by user ID, never by slot.
    int client = GetClientOfUserId(userId);
    if (client == 0)
    {
        return;
    }
    if (response.Status != HTTPStatus_Created || !IsRenownPlayer(client))
    {
        if (IsClientInGame(client))
        {
            ShowRenownMotdFallback(client);
        }
        return;
    }
    JSONObject data = view_as<JSONObject>(response.Data);
    char ticket[160], apiUrl[256], motdUrl[448];
    if (!data.GetString("ticket", ticket, sizeof(ticket)))
    {
        ShowRenownMotdFallback(client);
        return;
    }
    GetConVarString(g_CvarApiUrl, apiUrl, sizeof(apiUrl));
    FormatEx(motdUrl, sizeof(motdUrl), "%s/api/auth/steam/motd?ticket=%s", apiUrl, ticket);
    ShowRenownMotd(client, motdUrl);
}
#endif
