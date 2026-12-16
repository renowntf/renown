#if defined _RENOWN_END_SCREEN_INCLUDED
    #endinput
#endif
#define _RENOWN_END_SCREEN_INCLUDED

// The end screen: when a run ends, won or lost, every merc's game opens the
// big MOTD window on the website's end screen for that run (/match?runId=),
// signed in as their own Steam account: loot, XP, stars, the squad.
//
//   - It opens renown_end_screen_delay seconds after the run ends, so the
//     run's last sync is on its way first (the page also retries a while).
//   - The rating menu waits until the merc closes the window, so the two
//     never fight over the screen.
//   - The playlist's map change waits while end screens are still open, up
//     to renown_end_screen_hold seconds after they opened.
//   - A merc with the HTML MOTD turned off gets the link in chat instead.
//   - !endscreen (or !debrief) opens it again until the map changes.

ConVar g_CvarEndScreen;
ConVar g_CvarEndScreenDelay;
ConVar g_CvarEndScreenHold;

// The run the end screens show, and when they opened (engine time).
char g_EndScreenRunId[64];
float g_EndScreenOpenedAt;
// Open end screens, by user id so a reused slot is never mistaken for one.
int g_EndScreenUserId[MAXPLAYERS + 1];
bool g_EndScreenHoldAnnounced;

void CreateRenownEndScreenConVars()
{
    g_CvarEndScreen = CreateConVar("renown_end_screen", "1", "Open the website end screen in the MOTD window when a run ends", FCVAR_NOTIFY, true, 0.0, true, 1.0);
    g_CvarEndScreenDelay = CreateConVar("renown_end_screen_delay", "3.0", "Seconds after a run ends before the end screen opens", _, true, 0.0, true, 30.0);
    g_CvarEndScreenHold = CreateConVar("renown_end_screen_hold", "60", "Longest the playlist map change waits for open end screens, in seconds after they opened", _, true, 0.0, true, 180.0);
}

void InitRenownEndScreen()
{
    RegConsoleCmd("sm_endscreen", CommandRenownEndScreen, "Open the end screen of the run that just ended");
    RegConsoleCmd("sm_debrief", CommandRenownEndScreen, "Open the end screen of the run that just ended");
    // TF2 runs the panel's "cmd" when the MOTD window closes (motd.inc).
    AddCommandListener(OnRenownMotdClosed, "closed_htmlpage");
}

void ResetRenownEndScreen()
{
    g_EndScreenRunId[0] = '\0';
    g_EndScreenOpenedAt = 0.0;
    g_EndScreenHoldAnnounced = false;
    for (int client = 0; client <= MAXPLAYERS; client++)
    {
        g_EndScreenUserId[client] = 0;
    }
}

// Called by FinishRenownRun once the run is over, won or lost.
void OnRenownEndScreenRunEnded()
{
    ResetRenownEndScreen();
    if (!GetConVarBool(g_CvarEndScreen) || g_RunId[0] == '\0')
    {
        return;
    }
    strcopy(g_EndScreenRunId, sizeof(g_EndScreenRunId), g_RunId);
    RenownTrace("end_screen_scheduled", "run=%s", g_EndScreenRunId);
    CreateTimer(GetConVarFloat(g_CvarEndScreenDelay), Timer_RenownOpenEndScreens, _, TIMER_FLAG_NO_MAPCHANGE);
}

public Action Timer_RenownOpenEndScreens(Handle timer)
{
    g_EndScreenOpenedAt = GetEngineTime();
    for (int client = 1; client <= MaxClients; client++)
    {
        // IsRenownPlayer leaves bots out (a test build lets its stand-in in).
        if (IsRenownPlayer(client))
        {
            OpenRenownEndScreen(client);
        }
    }
    return Plugin_Stop;
}

bool IsRenownEndScreenOpen(int client)
{
    return client >= 1 && client <= MaxClients && g_EndScreenUserId[client] != 0
        && IsClientInGame(client) && g_EndScreenUserId[client] == GetClientUserId(client);
}

void OpenRenownEndScreen(int client)
{
    if (g_EndScreenRunId[0] == '\0')
    {
        return;
    }
    // The answer decides between the window and a chat link. A client that
    // cannot be asked (a test stand-in) gets the window.
    if (QueryClientConVar(client, "cl_disablehtmlmotd", OnRenownEndScreenMotdSetting) == QUERYCOOKIE_FAILED)
    {
        ShowRenownEndScreen(client);
    }
}

public void OnRenownEndScreenMotdSetting(QueryCookie cookie, int client, ConVarQueryResult result, const char[] name, const char[] value)
{
    if (!IsRenownPlayer(client) || g_EndScreenRunId[0] == '\0')
    {
        return;
    }
    if (result == ConVarQuery_Okay && StringToInt(value) != 0)
    {
        char link[320];
        FormatRenownEndScreenChatLink(link, sizeof(link));
        RenownChat(client, "End screen: {cmd}%s{reset}", link);
        RenownTrace("end_screen_link", "client=%d", client);
        AskRenownRatingAfterEndScreen(client);
        return;
    }
    ShowRenownEndScreen(client);
}

void ShowRenownEndScreen(int client)
{
    g_EndScreenUserId[client] = GetClientUserId(client);
    RenownTrace("end_screen_open", "client=%d run=%s", client, g_EndScreenRunId);
#if defined _ripext_included_
    RequestRenownMatchMOTD(client, g_EndScreenRunId);
#else
    ShowRenownPublicEndScreen(client);
#endif
}

// The end screen without a sign-in ticket: the page asks the merc to sign in.
void ShowRenownPublicEndScreen(int client)
{
    char url[320];
    FormatRenownEndScreenUrl(url, sizeof(url));
    ShowRenownMotd(client, url);
}

void FormatRenownEndScreenUrl(char[] url, int maxlen)
{
    char site[256];
    GetConVarString(g_CvarPublicMotdUrl, site, sizeof(site));
    int length = strlen(site);
    if (length > 0 && site[length - 1] == '/')
    {
        site[length - 1] = '\0';
    }
    FormatEx(url, maxlen, "%s/match?runId=%s", site, g_EndScreenRunId);
}

// The same page for chat: renown.tf/m/<run>, which the site redirects to
// /match?runId=<run>. No scheme, no query string.
void FormatRenownEndScreenChatLink(char[] link, int maxlen)
{
    char site[256], host[256];
    GetConVarString(g_CvarPublicMotdUrl, site, sizeof(site));
    FormatRenownAdvertLink(site, host, sizeof(host));
    FormatEx(link, maxlen, "%s/m/%s", host, g_EndScreenRunId);
}

public Action OnRenownMotdClosed(int client, const char[] command, int args)
{
    ForgetRenownMotdOpen(client);
    ResendRenownMotdHud(client);
    OnRenownJoinMotdClosed(client);
    if (!IsRenownEndScreenOpen(client))
    {
        return Plugin_Continue;
    }
    g_EndScreenUserId[client] = 0;
    RenownTrace("end_screen_closed", "client=%d", client);
    AskRenownRatingAfterEndScreen(client);
    return Plugin_Continue;
}

void AskRenownRatingAfterEndScreen(int client)
{
    if (IsRenownRatingOpen() && !HasRenownRated(client))
    {
        RenownTrace("end_screen_rating", "client=%d", client);
        ShowRenownRatingMenu(client);
    }
}

public Action CommandRenownEndScreen(int client, int args)
{
    if (!IsRenownPlayer(client))
    {
        return Plugin_Handled;
    }
    if (g_EndScreenRunId[0] == '\0')
    {
        RenownChat(client, "{error}No end screen until a run ends");
        return Plugin_Handled;
    }
    OpenRenownEndScreen(client);
    return Plugin_Handled;
}

// Asked by the playlist before it changes map after a run: true while an end
// screen is open and the hold has not run out.
bool RenownEndScreensHoldMap()
{
    if (g_EndScreenOpenedAt <= 0.0 || GetEngineTime() >= g_EndScreenOpenedAt + GetConVarFloat(g_CvarEndScreenHold))
    {
        return false;
    }
    int open = 0;
    for (int client = 1; client <= MaxClients; client++)
    {
        if (IsRenownEndScreenOpen(client))
        {
            open++;
        }
    }
    if (open > 0 && !g_EndScreenHoldAnnounced)
    {
        g_EndScreenHoldAnnounced = true;
        int left = RoundToCeil(g_EndScreenOpenedAt + GetConVarFloat(g_CvarEndScreenHold) - GetEngineTime());
        RenownChatAll("Next map in {value}%d s{reset} or when all end screens close", left);
    }
    RenownTrace("end_screen_hold", "open=%d", open);
    return open > 0;
}
