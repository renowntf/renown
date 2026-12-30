#if defined _RENOWN_MOTD_HUD_INCLUDED
    #endinput
#endif
#define _RENOWN_MOTD_HUD_INCLUDED

// Health and ammo after a web window closes. While TF2's text window is open
// it sets HIDEHUD_HEALTH on the local player every frame, and nothing clears
// the bit when it closes (CTFTextWindow::OnThink, tf_textwindow.cpp). The
// server's own value never changed, so it never sends it again, and a merc
// who was alive plays without health and ammo until the next death.
//
// So once the window is gone the server sets the bit for a moment and takes
// it off again: both are changes, and the second one brings the HUD back.

// TF2's bit for the health and ammo panels (HIDEHUD_HEALTH, shareddefs.h).
#define RENOWN_HIDEHUD_HEALTH (1 << 3)
// How long the bit stays on. One tick is too short: a game gets a snapshot
// only every few ticks, and a value that is back by then is never sent.
#define RENOWN_MOTD_HUD_RESEND_SECONDS 0.5

// Only the Close button reports a close. Escape, or another plugin's panel in
// its place, says nothing. The game takes no input while the window has the
// focus, so the first move or attack after a quiet look means it is gone.
#define RENOWN_MOTD_HUD_WATCH_STEP 0.5
// The window needs a moment to come up: moves before that tell nothing.
#define RENOWN_MOTD_HUD_SETTLE_SECONDS 1.5
#define RENOWN_MOTD_HUD_INPUT (IN_ATTACK | IN_ATTACK2 | IN_JUMP | IN_DUCK | IN_FORWARD | IN_BACK | IN_MOVELEFT | IN_MOVERIGHT)

// Whose window is watched, by user id, until when (engine time), and whether
// a look has found no input yet.
int g_RenownMotdHudWatch[MAXPLAYERS + 1];
float g_RenownMotdHudWatchUntil[MAXPLAYERS + 1];
bool g_RenownMotdHudQuiet[MAXPLAYERS + 1];
bool g_RenownMotdHudTicking[MAXPLAYERS + 1];

// From ShowRenownMotd (motd.inc).
void WatchRenownMotdHud(int client)
{
    g_RenownMotdHudWatch[client] = GetClientUserId(client);
    g_RenownMotdHudWatchUntil[client] = GetEngineTime() + RENOWN_MOTD_OPEN_MAX_SECONDS;
    g_RenownMotdHudQuiet[client] = false;
    if (!g_RenownMotdHudTicking[client] && !IsFakeClient(client))
    {
        g_RenownMotdHudTicking[client] = true;
        CreateTimer(RENOWN_MOTD_HUD_WATCH_STEP, Timer_RenownMotdHudWatch, client, TIMER_REPEAT);
    }
}

public Action Timer_RenownMotdHudWatch(Handle timer, int client)
{
    int userId = g_RenownMotdHudWatch[client];
    if (userId != 0 && GetClientOfUserId(userId) == client && IsClientInGame(client)
        && GetEngineTime() < g_RenownMotdHudWatchUntil[client]
        && (GetEngineTime() < g_RenownMotdOpenedAt[client] + RENOWN_MOTD_HUD_SETTLE_SECONDS
            || !LookRenownMotdHud(client, GetClientButtons(client))))
    {
        return Plugin_Continue;
    }
    g_RenownMotdHudWatch[client] = 0;
    g_RenownMotdHudTicking[client] = false;
    return Plugin_Stop;
}

// One look at the merc's buttons. True when the window is gone, and the HUD
// is sent again. The window still counts as open for the ads (ads.inc): a
// wrong guess here must never close a page the merc is reading.
bool LookRenownMotdHud(int client, int buttons)
{
    if ((buttons & RENOWN_MOTD_HUD_INPUT) == 0)
    {
        g_RenownMotdHudQuiet[client] = true;
        return false;
    }
    if (!g_RenownMotdHudQuiet[client])
    {
        return false;
    }
    ResendRenownMotdHud(client);
    OnRenownMotdLeft(client);
    return true;
}

// True when the resend started. A merc whose health is hidden on purpose
// keeps it hidden, and a dead one gets a new value on the next spawn anyway.
bool ResendRenownMotdHud(int client)
{
    if (client < 1 || client > MaxClients)
    {
        return false;
    }
    g_RenownMotdHudWatch[client] = 0;
    if (!IsClientInGame(client) || !IsPlayerAlive(client))
    {
        return false;
    }
    int hidden = GetEntProp(client, Prop_Send, "m_iHideHUD");
    if (hidden & RENOWN_HIDEHUD_HEALTH)
    {
        return false;
    }
    SetEntProp(client, Prop_Send, "m_iHideHUD", hidden | RENOWN_HIDEHUD_HEALTH);
    CreateTimer(RENOWN_MOTD_HUD_RESEND_SECONDS, Timer_RenownMotdHudBack, GetClientUserId(client), TIMER_FLAG_NO_MAPCHANGE);
    return true;
}

public Action Timer_RenownMotdHudBack(Handle timer, any userId)
{
    int client = GetClientOfUserId(userId);
    // TF2 hides the health of a dead merc itself and clears it on the spawn.
    if (client != 0 && IsClientInGame(client) && IsPlayerAlive(client))
    {
        SetEntProp(client, Prop_Send, "m_iHideHUD", GetEntProp(client, Prop_Send, "m_iHideHUD") & ~RENOWN_HIDEHUD_HEALTH);
    }
    return Plugin_Stop;
}

#if defined RENOWN_TESTS
#include <testing>

public void RenownTest_MotdHud()
{
    int merc = CreateRenownExpTestMerc("Hud");
    AssertTrue("a living stand-in", merc > 0 && IsPlayerAlive(merc));
    if (merc <= 0)
    {
        return;
    }
    int userId = GetClientUserId(merc);
    // Another bit, to see that the rest of the value stays as it was.
    int other = 1 << 8;
    SetEntProp(merc, Prop_Send, "m_iHideHUD", other);

    OnRenownMotdClosed(merc, "closed_htmlpage", 0);
    AssertEq("a closed window sends the hidden value first", GetEntProp(merc, Prop_Send, "m_iHideHUD"), other | RENOWN_HIDEHUD_HEALTH);
    AssertFalse("a second close does not start another", ResendRenownMotdHud(merc));
    Timer_RenownMotdHudBack(null, userId);
    AssertEq("then health and ammo are back", GetEntProp(merc, Prop_Send, "m_iHideHUD"), other);

    g_RenownMotdUserId[merc] = userId;
    g_RenownMotdOpenedAt[merc] = GetEngineTime();
    CloseRenownMotd(merc);
    AssertEq("so does a window the server closes", GetEntProp(merc, Prop_Send, "m_iHideHUD"), other | RENOWN_HIDEHUD_HEALTH);
    Timer_RenownMotdHudBack(null, userId);

    CloseRenownMotd(merc);
    AssertEq("with no window open nothing is sent", GetEntProp(merc, Prop_Send, "m_iHideHUD"), other);

    // A window whose close never came back, then an ad in the same panel.
    g_RenownMotdUserId[merc] = userId;
    g_RenownMotdOpenedAt[merc] = GetEngineTime() - RENOWN_MOTD_OPEN_MAX_SECONDS - 1.0;
    ForgetRenownMotdBehindAd(merc);
    AssertEq("so does an ad that closes an old window", GetEntProp(merc, Prop_Send, "m_iHideHUD"), other | RENOWN_HIDEHUD_HEALTH);
    AssertEq("the old window is forgotten", g_RenownMotdUserId[merc], 0);
    Timer_RenownMotdHudBack(null, userId);
    ForgetRenownMotdBehindAd(merc);
    AssertEq("an ad with no window before it sends nothing", GetEntProp(merc, Prop_Send, "m_iHideHUD"), other);

    // Escape: no close is reported, so the merc's next move tells.
    WatchRenownMotdHud(merc);
    AssertFalse("keys held since before the window tell nothing", LookRenownMotdHud(merc, IN_FORWARD));
    AssertFalse("nor does a merc who stands still", LookRenownMotdHud(merc, 0));
    AssertEq("so nothing is sent yet", GetEntProp(merc, Prop_Send, "m_iHideHUD"), other);
    AssertTrue("the first move after that means it closed", LookRenownMotdHud(merc, IN_FORWARD));
    AssertEq("and the hidden value is sent", GetEntProp(merc, Prop_Send, "m_iHideHUD"), other | RENOWN_HIDEHUD_HEALTH);
    AssertEq("the watch is over", g_RenownMotdHudWatch[merc], 0);
    Timer_RenownMotdHudBack(null, userId);
    AssertEq("health and ammo are back after Escape", GetEntProp(merc, Prop_Send, "m_iHideHUD"), other);

    SetEntProp(merc, Prop_Send, "m_iHideHUD", RENOWN_HIDEHUD_HEALTH);
    AssertFalse("health hidden on purpose is left alone", ResendRenownMotdHud(merc));
    AssertEq("and stays hidden", GetEntProp(merc, Prop_Send, "m_iHideHUD"), RENOWN_HIDEHUD_HEALTH);

    SetEntProp(merc, Prop_Send, "m_iHideHUD", 0);
    ForcePlayerSuicide(merc);
    AssertFalse("a dead merc needs no resend", ResendRenownMotdHud(merc));
    KickRenownExpTestMerc(merc);
}
#endif
