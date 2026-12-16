#if defined _RENOWN_MOTD_INCLUDED
    #endinput
#endif
#define _RENOWN_MOTD_INCLUDED

// The renown.tf portal in the in-game MOTD window. With REST in Pawn the
// server first asks the API for a one-time ticket that signs the merc in as
// their own Steam account; without it, or when that fails, the public page
// opens instead. The window opens <api>/api/auth/steam/motd#<ticket>: the
// ticket rides in the fragment, which never reaches a server log or a
// Referer, and the page there spends it (packages/auth steam-motd.ts).

// TF2's text window reads "cmd" as a number and sends the matching client
// command when the window closes: 5 is "closed_htmlpage". A string here reads
// as 0, so no close was ever reported.
#define RENOWN_MOTD_CMD_CLOSED_HTMLPAGE 5
// A window the close never came back for stops counting as open after this.
#define RENOWN_MOTD_OPEN_MAX_SECONDS 900.0

// Who has a Renown window open, by user id so a reused slot is never taken
// for one. The hidden ad panel (ads.inc) waits while it is open: loading the
// ad into the same panel would close the page the merc is reading.
int g_RenownMotdUserId[MAXPLAYERS + 1];
float g_RenownMotdOpenedAt[MAXPLAYERS + 1];
// The page the merc last asked a ticket for, so a ticket that fails opens
// the same page signed out (GetRenownSitePath; the rest fall back below).
char g_RenownMotdPurpose[MAXPLAYERS + 1][16];

// Steam may not have checked a merc's ID yet when they join and the join
// window opens: the ticket waits for it, once a second, this many times.
#define RENOWN_MOTD_AUTH_WAIT_TRIES 10

// Health and ammo back after a window closes.
#include "renown/motd_hud.inc"

// The big MOTD window, the way Titan opens it (titan/common/motd.inc): the
// page's address goes in "msg", "customsvr" makes it the big window. The
// address used to sit in "title" with "renown.tf" in "msg", so TF2 loaded
// "renown.tf" and every Renown window opened blank.
void ShowRenownMotd(int client, const char[] url)
{
    if (client < 1 || client > MaxClients || !IsClientInGame(client) || url[0] == '\0')
    {
        return;
    }

    KeyValues data = new KeyValues("data");
    data.SetString("title", "");
    data.SetNum("type", MOTDPANEL_TYPE_URL);
    data.SetString("msg", url);
    // HTML windows turned off (cl_disablehtmlmotd): TF2 shows the server's
    // text MOTD here instead, as it does for its own join MOTD.
    data.SetString("msg_fallback", "motd_text");
    data.SetNum("cmd", RENOWN_MOTD_CMD_CLOSED_HTMLPAGE);
    data.SetNum("customsvr", 1);
    ShowVGUIPanel(client, "info", data, true);
    delete data;
    g_RenownMotdUserId[client] = GetClientUserId(client);
    g_RenownMotdOpenedAt[client] = GetEngineTime();
    WatchRenownMotdHud(client);
}

bool IsRenownMotdOpen(int client)
{
    return client >= 1 && client <= MaxClients && g_RenownMotdUserId[client] != 0
        && IsClientInGame(client) && g_RenownMotdUserId[client] == GetClientUserId(client)
        && GetEngineTime() - g_RenownMotdOpenedAt[client] < RENOWN_MOTD_OPEN_MAX_SECONDS;
}

// From the "closed_htmlpage" listener (end_screen.inc).
void ForgetRenownMotdOpen(int client)
{
    if (client >= 1 && client <= MaxClients)
    {
        g_RenownMotdUserId[client] = 0;
    }
}

// The ad about to load (ads.inc) takes the panel from a window whose close
// never came back, so it ends here.
void ForgetRenownMotdBehindAd(int client)
{
    if (g_RenownMotdUserId[client] != 0)
    {
        ForgetRenownMotdOpen(client);
        ResendRenownMotdHud(client);
    }
}

// Closes the window and unloads its page, as Titan does.
void CloseRenownMotd(int client)
{
    bool open = IsRenownMotdOpen(client);
    ForgetRenownMotdOpen(client);
    if (open)
    {
        ResendRenownMotdHud(client);
    }
    if (client < 1 || client > MaxClients || !IsClientInGame(client) || IsFakeClient(client))
    {
        return;
    }
    KeyValues data = new KeyValues("data");
    data.SetString("title", "");
    data.SetNum("type", MOTDPANEL_TYPE_URL);
    data.SetString("msg", "about:blank");
    ShowVGUIPanel(client, "info", data, false);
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
    char path[16];
    if (client >= 1 && client <= MaxClients && GetRenownSitePath(g_RenownMotdPurpose[client], path, sizeof(path)))
    {
        ShowRenownPublicPage(client, path);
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

// The site's page for a ticket purpose that is open to anyone: the records
// pages, the Mann Co. Store and the season pass. False for the others.
bool GetRenownSitePath(const char[] purpose, char[] path, int maxlen)
{
    if (StrEqual(purpose, "records") || StrEqual(purpose, "pass"))
    {
        FormatEx(path, maxlen, "/%s", purpose);
        return true;
    }
    if (StrEqual(purpose, "store"))
    {
        strcopy(path, maxlen, "/mann-co");
        return true;
    }
    return false;
}

// One page of the site, signed out.
void ShowRenownPublicPage(int client, const char[] path)
{
    char web[256], page[288];
    GetRenownPortalUrl(web, sizeof(web));
    FormatEx(page, sizeof(page), "%s%s", web, path);
    ShowRenownMotd(client, page);
}

// The same page in the game's web window, signed in when it can be, with the
// link in chat for anyone whose HTML window is off.
void OpenRenownSitePage(int client, const char[] purpose)
{
    char path[16];
    if (!IsRenownMercInServer(client) || !GetRenownSitePath(purpose, path, sizeof(path)))
    {
        return;
    }
#if defined _ripext_included_
    RequestRenownMotdTicket(client, "/api/renown/motd-ticket", purpose, "");
#else
    ShowRenownPublicPage(client, path);
#endif
    char web[256], link[256];
    GetRenownPortalUrl(web, sizeof(web));
    FormatRenownAdvertLink(web, link, sizeof(link));
    RenownChat(client, "If nothing opens, go to {cmd}%s%s{reset}", link, path);
}

// The MOTD flow that sm_renown used to run, plus a chat line for players who
// have the HTML MOTD turned off and would otherwise see nothing happen
// (chatLink false: the join window, which says nothing in chat). A merc who
// just joined has no team yet and is signed in all the same.
void OpenRenownPortal(int client, bool chatLink = true)
{
    if (!IsRenownMercInServer(client))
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
    if (chatLink && publicUrl[0] != '\0')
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
// portal, "match" for a run's match page, with that run's id, "pick" for the
// Gauntlet pick, "mastery" for the class mastery board, "records", "store" and
// "pass" for those pages. tries: how many seconds it has waited for Steam to check the
// merc's ID.
void RequestRenownMotdTicket(int client, const char[] path, const char[] purpose, const char[] runId, int tries = 0)
{
    if (client < 1 || client > MaxClients || !IsClientInGame(client))
    {
        return;
    }
    strcopy(g_RenownMotdPurpose[client], sizeof(g_RenownMotdPurpose[]), purpose);
    char url[256], token[256], serverId[64], steamId[32];
    GetConVarString(g_CvarApiUrl, url, sizeof(url));
    GetConVarString(g_CvarSyncToken, token, sizeof(token));
    GetConVarString(g_CvarServerId, serverId, sizeof(serverId));
    if (url[0] == '\0' || token[0] == '\0')
    {
        ShowRenownMotdFallback(client);
        return;
    }
    if (!GetClientAuthId(client, AuthId_SteamID64, steamId, sizeof(steamId), true))
    {
        if (tries < RENOWN_MOTD_AUTH_WAIT_TRIES && !IsFakeClient(client))
        {
            DataPack pack;
            CreateDataTimer(1.0, Timer_RenownMotdTicketRetry, pack, TIMER_FLAG_NO_MAPCHANGE);
            pack.WriteCell(GetClientUserId(client));
            pack.WriteCell(tries + 1);
            pack.WriteString(path);
            pack.WriteString(purpose);
            pack.WriteString(runId);
            return;
        }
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

public Action Timer_RenownMotdTicketRetry(Handle timer, DataPack pack)
{
    pack.Reset();
    int client = GetClientOfUserId(pack.ReadCell());
    int tries = pack.ReadCell();
    char path[64], purpose[16], runId[72];
    pack.ReadString(path, sizeof(path));
    pack.ReadString(purpose, sizeof(purpose));
    pack.ReadString(runId, sizeof(runId));
    if (client != 0)
    {
        RequestRenownMotdTicket(client, path, purpose, runId, tries);
    }
    return Plugin_Stop;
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
    if (response.Status != HTTPStatus_Created || !IsRenownMercInServer(client))
    {
        RenownTrace("motd_signin_failed", "client=%d purpose=%s status=%d", client, g_RenownMotdPurpose[client], response.Status);
        if (IsClientInGame(client))
        {
            ShowRenownMotdFallback(client);
        }
        return;
    }
    JSONObject data = view_as<JSONObject>(response.Data);
    char ticket[160], apiUrl[256], motdUrl[448];
    if (!data.GetString("ticket", ticket, sizeof(ticket)) || !GetRenownApiBase(apiUrl, sizeof(apiUrl))
        || !FormatRenownMotdSignInUrl(apiUrl, ticket, motdUrl, sizeof(motdUrl)))
    {
        RenownTrace("motd_signin_failed", "client=%d purpose=%s ticket_unreadable=1", client, g_RenownMotdPurpose[client]);
        ShowRenownMotdFallback(client);
        return;
    }
    RenownTrace("motd_signin", "client=%d purpose=%s", client, g_RenownMotdPurpose[client]);
    ShowRenownMotd(client, motdUrl);
}
#endif

// The address the window opens for a ticket: the API's MOTD sign-in page
// with the ticket in the fragment. False for a ticket that is not one.
bool FormatRenownMotdSignInUrl(const char[] apiBase, const char[] ticket, char[] url, int maxlen)
{
    int length = strlen(ticket);
    if (length < 32 || length > 128)
    {
        return false;
    }
    for (int index = 0; index < length; index++)
    {
        if (!IsCharAlpha(ticket[index]) && !IsCharNumeric(ticket[index]) && ticket[index] != '-')
        {
            return false;
        }
    }
    FormatEx(url, maxlen, "%s/api/auth/steam/motd#%s", apiBase, ticket);
    return true;
}

#if defined RENOWN_TESTS
#include <testing>

public void RenownTest_MotdSignIn()
{
    char ticket[80] = "0123456789abcdef-0123456789ABCDEF-0123456789";
    char url[448];
    AssertTrue("a ticket makes the sign-in address", FormatRenownMotdSignInUrl("https://api.renown.tf", ticket, url, sizeof(url)));
    AssertTrue("the ticket rides in the fragment", StrEqual(url, "https://api.renown.tf/api/auth/steam/motd#0123456789abcdef-0123456789ABCDEF-0123456789"));
    AssertTrue("never in the query", StrContains(url, "?ticket=") == -1);
    AssertFalse("a short ticket is refused", FormatRenownMotdSignInUrl("https://api.renown.tf", "abc", url, sizeof(url)));
    char path[16];
    AssertTrue("the store has a page", GetRenownSitePath("store", path, sizeof(path)));
    AssertStrEq("the store is the Mann Co. Store", path, "/mann-co");
    AssertTrue("the pass has a page", GetRenownSitePath("pass", path, sizeof(path)));
    AssertStrEq("the pass page", path, "/pass");
    AssertTrue("the records have a page", GetRenownSitePath("records", path, sizeof(path)));
    AssertStrEq("the records page", path, "/records");
    AssertFalse("the portal falls back on its own", GetRenownSitePath("", path, sizeof(path)));
    AssertFalse("a pick falls back to its menu", GetRenownSitePath("pick", path, sizeof(path)));
    AssertFalse("a ticket with other characters is refused", FormatRenownMotdSignInUrl("https://api.renown.tf", "0123456789abcdef0123456789abcdef&x=1", url, sizeof(url)));
}
#endif
