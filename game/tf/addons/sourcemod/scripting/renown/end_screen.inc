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
//   - A merc who is jumping gets it a moment later: TF2 gives the window's
//     Close button the focus as it opens (CTFTextWindow::SetVisible), so the
//     next press of the jump key would close it unread.
//   - The rating menu waits until the merc closes the window, so the two
//     never fight over the screen.
//   - The playlist's map change waits while end screens are still open, up
//     to renown_end_screen_hold seconds after they opened.
//   - A merc with the HTML MOTD turned off gets the link in chat instead.
//   - !endscreen (or !debrief) opens it again until the map changes.

// The window waits until the merc left the jump key alone this long, at most
// RENOWN_END_SCREEN_JUMP_WAIT seconds past its time.
#define RENOWN_END_SCREEN_JUMP_QUIET 1.0
#define RENOWN_END_SCREEN_JUMP_WAIT 6.0
#define RENOWN_END_SCREEN_STEP 0.1
// A window closed sooner than this was hardly read: chat says how to get it
// back.
#define RENOWN_END_SCREEN_QUICK_CLOSE 5.0

ConVar g_CvarEndScreen;
ConVar g_CvarEndScreenDelay;
ConVar g_CvarEndScreenHold;

// The run the end screens show, and when they opened (engine time).
char g_EndScreenRunId[64];
float g_EndScreenOpenedAt;
// An Expedition merc's run is their own session, saved under its own run id
// (exp_session.inc): the last one of each merc, by user id, and whether the
// run that ended was made of them.
char g_EndScreenOwnRunId[MAXPLAYERS + 1][64];
int g_EndScreenOwnUserId[MAXPLAYERS + 1];
bool g_EndScreenOwnRuns;
// Open end screens, by user id so a reused slot is never mistaken for one.
int g_EndScreenUserId[MAXPLAYERS + 1];
bool g_EndScreenHoldAnnounced;
// Who still waits for the window, by user id, and when they last jumped.
int g_EndScreenWaitUserId[MAXPLAYERS + 1];
float g_EndScreenJumpedAt[MAXPLAYERS + 1];
// When the windows are due (engine time), and which run end the timer is for.
float g_EndScreenDueAt;
int g_EndScreenTimerRun;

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
    g_EndScreenOwnRuns = false;
    g_EndScreenOpenedAt = 0.0;
    g_EndScreenHoldAnnounced = false;
    for (int client = 0; client <= MAXPLAYERS; client++)
    {
        g_EndScreenUserId[client] = 0;
        g_EndScreenWaitUserId[client] = 0;
        g_EndScreenJumpedAt[client] = 0.0;
    }
}

// Called by FinishRenownRun once the run is over, won or lost.
void OnRenownEndScreenRunEnded()
{
    ResetRenownEndScreen();
    // A workshop mission's run is never sent, so the page has nothing to show.
    if (!GetConVarBool(g_CvarEndScreen) || g_RunId[0] == '\0' || IsRenownPlayerMissionMap())
    {
        return;
    }
    strcopy(g_EndScreenRunId, sizeof(g_EndScreenRunId), g_RunId);
    g_EndScreenOwnRuns = IsRenownExpeditionMode();
    RenownTrace("end_screen_scheduled", "run=%s", g_EndScreenRunId);
    g_EndScreenDueAt = GetEngineTime() + GetConVarFloat(g_CvarEndScreenDelay);
    CreateTimer(RENOWN_END_SCREEN_STEP, Timer_RenownOpenEndScreens, ++g_EndScreenTimerRun, TIMER_REPEAT | TIMER_FLAG_NO_MAPCHANGE);
}

// Called as a merc's session is closed, just before the run ends.
void KeepRenownEndScreenRun(int client, const char[] runId)
{
    strcopy(g_EndScreenOwnRunId[client], sizeof(g_EndScreenOwnRunId[]), runId);
    g_EndScreenOwnUserId[client] = GetClientUserId(client);
}

// The run whose page this merc sees: their own session's in an Expedition,
// the squad's elsewhere.
void GetRenownEndScreenRunId(int client, char[] runId, int maxlen)
{
    bool own = g_EndScreenOwnRuns && g_EndScreenRunId[0] != '\0' && client >= 1 && client <= MaxClients
        && IsClientInGame(client) && g_EndScreenOwnUserId[client] == GetClientUserId(client);
    strcopy(runId, maxlen, own ? g_EndScreenOwnRunId[client] : g_EndScreenRunId);
}

public Action Timer_RenownOpenEndScreens(Handle timer, int timerRun)
{
    // Another run ended since: its own timer opens the windows.
    if (timerRun != g_EndScreenTimerRun || g_EndScreenRunId[0] == '\0')
    {
        return Plugin_Stop;
    }
    float now = GetEngineTime();
    bool due = now >= g_EndScreenDueAt;
    bool first = due && g_EndScreenOpenedAt <= 0.0;
    if (first)
    {
        g_EndScreenOpenedAt = now;
    }
    bool waiting = false;
    for (int client = 1; client <= MaxClients; client++)
    {
        // IsRenownPlayer leaves bots out (a test build lets its stand-in in).
        if (!IsRenownPlayer(client))
        {
            continue;
        }
        if ((GetClientButtons(client) & IN_JUMP) != 0)
        {
            g_EndScreenJumpedAt[client] = now;
        }
        if (first)
        {
            g_EndScreenWaitUserId[client] = GetClientUserId(client);
        }
        if (!due || g_EndScreenWaitUserId[client] != GetClientUserId(client))
        {
            continue;
        }
        if (!RenownEndScreenMayOpen(now, g_EndScreenJumpedAt[client], g_EndScreenDueAt))
        {
            waiting = true;
            continue;
        }
        g_EndScreenWaitUserId[client] = 0;
        OpenRenownEndScreen(client);
    }
    return due && !waiting ? Plugin_Stop : Plugin_Continue;
}

// False while a merc still jumps, until the wait runs out.
bool RenownEndScreenMayOpen(float now, float jumpedAt, float dueAt)
{
    return jumpedAt <= 0.0 || now - jumpedAt >= RENOWN_END_SCREEN_JUMP_QUIET
        || now - dueAt >= RENOWN_END_SCREEN_JUMP_WAIT;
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
        FormatRenownEndScreenChatLink(client, link, sizeof(link));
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
    char runId[64];
    GetRenownEndScreenRunId(client, runId, sizeof(runId));
    RenownTrace("end_screen_open", "client=%d run=%s", client, runId);
#if defined _ripext_included_
    RequestRenownMatchMOTD(client, runId);
#else
    ShowRenownPublicEndScreen(client);
#endif
}

// The end screen without a sign-in ticket: the page asks the merc to sign in.
void ShowRenownPublicEndScreen(int client)
{
    char url[320];
    FormatRenownEndScreenUrl(client, url, sizeof(url));
    ShowRenownMotd(client, url);
}

void FormatRenownEndScreenUrl(int client, char[] url, int maxlen)
{
    char site[256], runId[64];
    GetRenownEndScreenRunId(client, runId, sizeof(runId));
    GetConVarString(g_CvarPublicMotdUrl, site, sizeof(site));
    int length = strlen(site);
    if (length > 0 && site[length - 1] == '/')
    {
        site[length - 1] = '\0';
    }
    FormatEx(url, maxlen, "%s/match?runId=%s", site, runId);
}

// The same page for chat: renown.tf/m/<run>, which the site redirects to
// /match?runId=<run>. No scheme, no query string.
void FormatRenownEndScreenChatLink(int client, char[] link, int maxlen)
{
    char site[256], host[256], runId[64];
    GetRenownEndScreenRunId(client, runId, sizeof(runId));
    GetConVarString(g_CvarPublicMotdUrl, site, sizeof(site));
    FormatRenownAdvertLink(site, host, sizeof(host));
    FormatEx(link, maxlen, "%s/m/%s", host, runId);
}

public Action OnRenownMotdClosed(int client, const char[] command, int args)
{
    ForgetRenownMotdOpen(client);
    ResendRenownMotdHud(client);
    OnRenownJoinMotdClosed(client);
    FinishRenownEndScreen(client);
    return Plugin_Continue;
}

// Escape reports no close: the merc's first move tells (motd_hud.inc). What
// waits for a close goes on now. A window from before the end screens is not
// an end screen.
void OnRenownMotdLeft(int client)
{
    OnRenownJoinMotdClosed(client);
    OnRenownGauntletMotdClosed(client, "closed_htmlpage", 0);
    if (g_RenownMotdOpenedAt[client] >= g_EndScreenOpenedAt)
    {
        FinishRenownEndScreen(client);
    }
}

// The merc is done with their end screen: it holds the map no longer, and
// the rating menu gets its turn.
void FinishRenownEndScreen(int client)
{
    if (!IsRenownEndScreenOpen(client))
    {
        return;
    }
    g_EndScreenUserId[client] = 0;
    float shown = GetEngineTime() - g_RenownMotdOpenedAt[client];
    RenownTrace("end_screen_closed", "client=%d after=%.1f", client, shown);
    if (shown < RENOWN_END_SCREEN_QUICK_CLOSE)
    {
        RenownChat(client, "{cmd}!endscreen{reset} opens the end screen again");
    }
    AskRenownRatingAfterEndScreen(client);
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
