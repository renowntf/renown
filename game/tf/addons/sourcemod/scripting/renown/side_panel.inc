#if defined _RENOWN_SIDE_PANEL_INCLUDED
    #endinput
#endif
#define _RENOWN_SIDE_PANEL_INCLUDED

// TF2's right side panel (the KeyHintText message). This file is its only
// writer: every message replaces the whole panel, so two writers would wipe
// each other's text (renowntf/renown#339). It has
//
//   - a notice for a few seconds: an announcement or team contract progress
//   - the wave and mission of the run timer (timer_panel.inc)
//   - the contracts the merc tracks (contract_rotation_panel.inc)
//
// All when they fit, else the notice alone, and the timer and the contracts
// in turn. The panel is sent again every
// second, or TF2 fades it out. It makes no sound. Included from timer.inc.

#define RENOWN_SIDE_PANEL_SECONDS 1.0
#define RENOWN_SIDE_NOTICE_SECONDS 8.0
#define RENOWN_SIDE_TURN_SECONDS 8
// A user message holds 255 bytes: one for the count, one for the end.
#define RENOWN_SIDE_PANEL_BYTES 252

char g_SideNotice[256];
float g_SideNoticeUntil;
bool g_SidePanelShown[MAXPLAYERS + 1];

void InitRenownSidePanel()
{
    CreateTimer(RENOWN_SIDE_PANEL_SECONDS, Timer_RenownSidePanel, _, TIMER_REPEAT);
}

public Action Timer_RenownSidePanel(Handle timer)
{
    TickRenownTimerBests();
    DrawRenownSidePanels();
    return Plugin_Continue;
}

// A text for everyone, for a few seconds.
void ShowRenownSideNotice(const char[] text)
{
    strcopy(g_SideNotice, sizeof(g_SideNotice), text);
    TrimString(g_SideNotice);
    g_SideNoticeUntil = GetEngineTime() + RENOWN_SIDE_NOTICE_SECONDS;
    DrawRenownSidePanels();
}

void DrawRenownSidePanels()
{
    if (g_KeyHintTextMessage < 0)
    {
        return;
    }
    bool notice = g_SideNotice[0] != '\0' && GetEngineTime() < g_SideNoticeUntil;
    RenownTimerView view;
    bool timer = ReadRenownTimerView(view);
    char text[512], run[256];
    for (int client = 1; client <= MaxClients; client++)
    {
        // The scoreboard covers the panel: it waits until Tab is up again.
        if (!IsRenownPlayer(client) || (GetClientButtons(client) & IN_SCORE))
        {
            continue;
        }
        run[0] = '\0';
        if (timer && IsRenownTimerSideOn(client))
        {
            FormatRenownTimerSide(client, view, true, run, sizeof(run));
        }
        bool timed = run[0] != '\0';
        if (IsRenownTimerSideOn(client))
        {
            AddRenownSideTracked(client, (GetTime() / RENOWN_SIDE_TURN_SECONDS) % 2 == 1, run, sizeof(run));
        }
        JoinRenownSidePanel(notice ? g_SideNotice : "", run, text, sizeof(text));
        SendRenownSidePanel(client, text);
        if (timed)
        {
            LogRenownTimerStars(client, view);
        }
    }
}

// Puts the merc's tracked contracts under the run timer. When both do not fit
// they stand in its place while it is their turn.
void AddRenownSideTracked(int client, bool turn, char[] run, int maxlen)
{
    char tracked[256];
    bool timed = run[0] != '\0';
    // The timer's text ends its last line.
    FormatRenownTracked(client, timed ? RENOWN_SIDE_PANEL_BYTES - strlen(run) - 2 : RENOWN_SIDE_PANEL_BYTES, tracked, sizeof(tracked));
    if (tracked[0] != '\0')
    {
        Format(run, maxlen, timed ? "%s \n%s" : "%s%s", run, tracked);
        return;
    }
    if (timed && turn)
    {
        FormatRenownTracked(client, RENOWN_SIDE_PANEL_BYTES, tracked, sizeof(tracked));
        if (tracked[0] != '\0')
        {
            strcopy(run, maxlen, tracked);
        }
    }
}

// The notice over the run timer, or alone when both do not fit.
void JoinRenownSidePanel(const char[] notice, const char[] run, char[] buffer, int maxlen)
{
    if (notice[0] == '\0')
    {
        strcopy(buffer, maxlen, run);
    }
    else if (run[0] == '\0' || strlen(notice) + 3 + strlen(run) > RENOWN_SIDE_PANEL_BYTES)
    {
        strcopy(buffer, maxlen, notice);
    }
    else
    {
        FormatEx(buffer, maxlen, "%s\n \n%s", notice, run);
    }
    // The client reads %...% as a key bind.
    ReplaceString(buffer, maxlen, "%", " percent");
    ClipRenownSideText(buffer, RENOWN_SIDE_PANEL_BYTES);
}

// At most `bytes` bytes, never with half of a UTF-8 letter at the end.
void ClipRenownSideText(char[] text, int bytes)
{
    if (strlen(text) <= bytes)
    {
        return;
    }
    while (bytes > 0 && (text[bytes] & 0xC0) == 0x80)
    {
        bytes--;
    }
    text[bytes] = '\0';
}

// An empty text is sent once, to clear the panel.
void SendRenownSidePanel(int client, const char[] text)
{
    if (text[0] == '\0' && !g_SidePanelShown[client])
    {
        return;
    }
    Handle message = StartMessageOne("KeyHintText", client);
    if (message == null)
    {
        return;
    }
    g_SidePanelShown[client] = text[0] != '\0';
    if (GetFeatureStatus(FeatureType_Native, "GetUserMessageType") == FeatureStatus_Available && GetUserMessageType() == UM_Protobuf)
    {
        PbAddString(message, "hints", text);
    }
    else
    {
        BfWriteByte(message, 1);
        BfWriteString(message, text);
    }
    EndMessage();
}
