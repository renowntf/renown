#if defined _RENOWN_NOTIFICATIONS_INCLUDED
    #endinput
#endif
#define _RENOWN_NOTIFICATIONS_INCLUDED

#include <stocksoup/tf/hud_notify>

// Notifications (rules in game-data notifications.ts, API in
// notification-store.ts and announcement-store.ts).
//
// Announcements: an admin writes them on renown.tf. The heartbeat answer's
// "announcements" array lists the live ones for the game servers (id,
// title, body, link, severity). Each is shown to every player as a TF2 HUD
// notice and in chat, once per map per player. A player who joins
// later sees the live ones a few seconds after joining.
//
// Unread: the sync answer's "notifications" object holds the merc's unread
// count on renown.tf ("unread"). The first answer after a merc joins says it
// in chat once, when there is anything to read.
//
// An API older than these fields sends neither, and nothing is shown.
// renown_notifications 0 turns both off. Nothing here touches combat.

#define RENOWN_NOTICE_MAX 8
#define RENOWN_NOTICE_ID_LENGTH 40
// An announcement's title has up to 80 characters (game-data
// NOTIFICATION_TITLE_MAX), at most 3 UTF-8 bytes for each.
#define RENOWN_NOTICE_TITLE_LENGTH 241
// The title on the HUD card, in bytes: one game message carries it with the
// icon's name.
#define RENOWN_NOTICE_HUD_BYTES 95
// An announcement's text has up to 600 characters (game-data
// ANNOUNCEMENT_BODY_MAX), at most 3 UTF-8 bytes for each.
#define RENOWN_NOTICE_BODY_LENGTH 1801
// The words one chat message carries, in bytes: it holds about 250, and the
// colours and the ": " after the title take 12.
#define RENOWN_NOTICE_CHAT_BYTES 228
// A title that leaves less room than this for the text has its own line.
#define RENOWN_NOTICE_FIRST_ROOM 60
// Seconds after joining before a player is shown the live announcements, so
// the notice is not lost behind the loading screen or the MOTD.
#define RENOWN_NOTICE_JOIN_DELAY 20.0

ConVar g_CvarRenownNotifications;
char g_RenownNoticeIds[RENOWN_NOTICE_MAX][RENOWN_NOTICE_ID_LENGTH];
char g_RenownNoticeTitles[RENOWN_NOTICE_MAX][RENOWN_NOTICE_TITLE_LENGTH];
char g_RenownNoticeBodies[RENOWN_NOTICE_MAX][RENOWN_NOTICE_BODY_LENGTH];
char g_RenownNoticeSeverities[RENOWN_NOTICE_MAX][16];
int g_RenownNoticeCount;
// Which live announcements each player saw on this map.
bool g_RenownNoticeSeen[MAXPLAYERS + 1][RENOWN_NOTICE_MAX];
// True once the join delay passed: notices can be shown to the player.
bool g_RenownNoticeReady[MAXPLAYERS + 1];
// Who was told their unread count, by user ID: it survives a map change but
// not a reconnect, so a player hears it once per connection. Never cleared.
int g_RenownUnreadToldUserId[MAXPLAYERS + 1];

void InitRenownNotifications()
{
    g_CvarRenownNotifications = CreateConVar("renown_notifications", "1", "Show renown.tf announcements and the unread notification count (1 on, 0 off)", FCVAR_NONE, true, 0.0, true, 1.0);
}

bool RenownNotificationsOn()
{
    return g_CvarRenownNotifications == null || g_CvarRenownNotifications.BoolValue;
}

// A new map: every player sees the live announcements again, and the last
// map's end screen is over (end_screen.inc).
void RenownNotificationsMapStart()
{
    ResetRenownEndScreen();
    for (int client = 0; client <= MaxClients; client++)
    {
        for (int index = 0; index < RENOWN_NOTICE_MAX; index++)
        {
            g_RenownNoticeSeen[client][index] = false;
        }
    }
}

void ResetRenownNotificationsClient(int client)
{
    for (int index = 0; index < RENOWN_NOTICE_MAX; index++)
    {
        g_RenownNoticeSeen[client][index] = false;
    }
    g_RenownNoticeReady[client] = false;
    if (client >= 1 && client <= MaxClients && IsClientInGame(client) && !IsFakeClient(client))
    {
        CreateTimer(RENOWN_NOTICE_JOIN_DELAY, Timer_RenownNoticeJoin, GetClientUserId(client), TIMER_FLAG_NO_MAPCHANGE);
    }
}

public Action Timer_RenownNoticeJoin(Handle timer, any userId)
{
    int client = GetClientOfUserId(userId);
    if (client > 0)
    {
        g_RenownNoticeReady[client] = true;
        ShowRenownNoticesTo(client);
    }
    return Plugin_Stop;
}

// The HUD icon of a severity (tf/scripts/mod_textures.txt).
void GetRenownNoticeIcon(const char[] severity, char[] icon, int maxlen)
{
    if (StrEqual(severity, "maintenance") || StrEqual(severity, "warning"))
    {
        strcopy(icon, maxlen, "ico_notify_sixty_seconds");
    }
    else if (StrEqual(severity, "event"))
    {
        strcopy(icon, maxlen, "ico_notify_golden_wrench");
    }
    else
    {
        strcopy(icon, maxlen, "ico_notify_flag_moving_alt");
    }
}

// The next piece of an announcement's text that fits in room bytes, cut at a
// space where there is one. Moves start past it. False when no text is left.
bool TakeRenownNoticePiece(const char[] body, int &start, int room, char[] piece, int maxlen)
{
    while (body[start] == ' ' || body[start] == '\n' || body[start] == '\r')
    {
        start++;
    }
    if (body[start] == '\0')
    {
        return false;
    }
    int end = RenownGlobalChatPieceEnd(body, start, room);
    strcopy(piece, end - start + 1 < maxlen ? end - start + 1 : maxlen, body[start]);
    start = end;
    return true;
}

// The room for text in the chat line of a title this long, in bytes. 0: the
// title has the line to itself.
int RenownNoticeFirstRoom(int titleBytes)
{
    int room = RENOWN_NOTICE_CHAT_BYTES - titleBytes;
    return room < RENOWN_NOTICE_FIRST_ROOM ? 0 : room;
}

// Shows the player each live announcement they have not seen on this map.
void ShowRenownNoticesTo(int client)
{
    if (!RenownNotificationsOn() || !g_RenownNoticeReady[client] || !IsRenownChatTarget(client))
    {
        return;
    }
    char icon[40], card[RENOWN_NOTICE_HUD_BYTES + 1], piece[RENOWN_NOTICE_CHAT_BYTES + 1];
    for (int index = 0; index < g_RenownNoticeCount; index++)
    {
        if (g_RenownNoticeSeen[client][index])
        {
            continue;
        }
        g_RenownNoticeSeen[client][index] = true;
        GetRenownNoticeIcon(g_RenownNoticeSeverities[index], icon, sizeof(icon));
        CopyRenownGlobalChatName(g_RenownNoticeTitles[index], card, sizeof(card), RENOWN_NOTICE_HUD_BYTES);
        TF2_ShowHudNotificationToClient(client, icon, TFTeam_Unassigned, "%s", card);
        int start = 0;
        int room = RenownNoticeFirstRoom(strlen(g_RenownNoticeTitles[index]));
        if (room > 0 && TakeRenownNoticePiece(g_RenownNoticeBodies[index], start, room, piece, sizeof(piece)))
        {
            RenownChat(client, "{value}%s{reset}: %s", g_RenownNoticeTitles[index], piece);
        }
        else
        {
            RenownChat(client, "{value}%s", g_RenownNoticeTitles[index]);
        }
        // A chat message cuts what does not fit: the rest gets its own lines.
        while (TakeRenownNoticePiece(g_RenownNoticeBodies[index], start, RENOWN_NOTICE_CHAT_BYTES, piece, sizeof(piece)))
        {
            RenownChat(client, "%s", piece);
        }
    }
}

void ShowRenownNoticesToAll()
{
    for (int client = 1; client <= MaxClients; client++)
    {
        ShowRenownNoticesTo(client);
    }
}

#if defined _ripext_included_
// Reads the "announcements" array of a heartbeat answer: the live list now.
void ApplyRenownNotificationAnnouncements(JSONObject root)
{
    if (root == null)
    {
        return;
    }
    JSONArray list = GetRenownJsonList(root, "announcements");
    if (list == null)
    {
        return;
    }
    char ids[RENOWN_NOTICE_MAX][RENOWN_NOTICE_ID_LENGTH];
    // Static: too large for the plugin's stack.
    static char titles[RENOWN_NOTICE_MAX][RENOWN_NOTICE_TITLE_LENGTH];
    static char bodies[RENOWN_NOTICE_MAX][RENOWN_NOTICE_BODY_LENGTH];
    char severities[RENOWN_NOTICE_MAX][16];
    int count = 0;
    for (int entry = 0; entry < list.Length && count < RENOWN_NOTICE_MAX; entry++)
    {
        JSONObject item = view_as<JSONObject>(list.Get(entry));
        if (item == null)
        {
            continue;
        }
        bool named = item.GetString("id", ids[count], RENOWN_NOTICE_ID_LENGTH) && item.GetString("title", titles[count], RENOWN_NOTICE_TITLE_LENGTH);
        if (!item.GetString("body", bodies[count], RENOWN_NOTICE_BODY_LENGTH))
        {
            bodies[count][0] = '\0';
        }
        if (!item.GetString("severity", severities[count], sizeof(severities[])))
        {
            strcopy(severities[count], sizeof(severities[]), "info");
        }
        delete item;
        if (named && ids[count][0] != '\0' && titles[count][0] != '\0')
        {
            count++;
        }
    }
    delete list;

    // Each player keeps what they saw of an announcement that is still live.
    bool seen[MAXPLAYERS + 1][RENOWN_NOTICE_MAX];
    for (int index = 0; index < count; index++)
    {
        for (int old = 0; old < g_RenownNoticeCount; old++)
        {
            if (!StrEqual(ids[index], g_RenownNoticeIds[old]))
            {
                continue;
            }
            for (int client = 0; client <= MaxClients; client++)
            {
                seen[client][index] = g_RenownNoticeSeen[client][old];
            }
            break;
        }
    }
    for (int index = 0; index < RENOWN_NOTICE_MAX; index++)
    {
        bool live = index < count;
        strcopy(g_RenownNoticeIds[index], RENOWN_NOTICE_ID_LENGTH, live ? ids[index] : "");
        strcopy(g_RenownNoticeTitles[index], RENOWN_NOTICE_TITLE_LENGTH, live ? titles[index] : "");
        strcopy(g_RenownNoticeBodies[index], RENOWN_NOTICE_BODY_LENGTH, live ? bodies[index] : "");
        strcopy(g_RenownNoticeSeverities[index], 16, live ? severities[index] : "");
        for (int client = 0; client <= MaxClients; client++)
        {
            g_RenownNoticeSeen[client][index] = live && seen[client][index];
        }
    }
    g_RenownNoticeCount = count;
    ShowRenownNoticesToAll();
}

// Reads the "notifications" object of a sync answer: once per connection,
// a merc with something unread on renown.tf hears of it.
void AnnounceRenownUnreadNotifications(int client, HTTPResponse response)
{
    if (!RenownNotificationsOn() || !IsRenownChatTarget(client))
    {
        return;
    }
    int userId = GetClientUserId(client);
    if (g_RenownUnreadToldUserId[client] == userId)
    {
        return;
    }
    JSONObject notifications = GetRenownAnswerObject(response, "notifications");
    if (notifications == null)
    {
        return;
    }
    int unread = GetRenownJsonInt(notifications, "unread");
    delete notifications;
    g_RenownUnreadToldUserId[client] = userId;
    if (unread == 1)
    {
        RenownChat(client, "{value}1 new notification{reset} on {cmd}renown.tf{reset}");
    }
    else if (unread > 1)
    {
        RenownChat(client, "{value}%d new notifications{reset} on {cmd}renown.tf{reset}", unread);
    }
}
#endif
