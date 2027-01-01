#if defined _RENOWN_GLOBAL_CHAT_INCLUDED
    #endinput
#endif
#define _RENOWN_GLOBAL_CHAT_INCLUDED

// The global chat in game (rules in game-data chat.ts, API in
// routes/chat-game.ts): one chat for renown.tf and every game server.
//
// Writing: a merc types "!g hello" (or "/g hello", which keeps the command
// itself out of the local chat). The server posts the line to
// /server-chat with its sync token. The API decides: it knows the mutes and
// bans, the rate limit, the length and the word filter, and answers with the
// line as it is shown or with the reason it was refused, which the merc is
// told. The server never prints a line the API did not take.
//
// Reading: the server holds one request open on /server-chat/poll. The API
// answers the moment a line is written anywhere else, or empty after 25
// seconds, and the server asks again. Nothing is asked while no human is
// connected, and a server that was empty for two minutes starts from the
// newest line, so old lines are never replayed into a game. A map change is
// shorter: the lines written meanwhile are asked for again once a merc is in.
//
// Drawing: a line looks like local chat, with a grey "(server)" tag in front
// (#274). The writer's server sends their title, its colour and their name
// colour with the line, and every server draws them with local chat's own
// FormatRenownChatSpeaker (cosmetics.inc).
//
// Without REST in Pawn, or without renown_sync_url, the sync token and
// renown_server_id, the command says the chat is not set up and nothing is
// asked. renown_global_chat 0 turns it off. Nothing here touches combat.
//
// A merc's ordinary public chat shows on the site too, not on the other
// servers (global_chat_relay.inc).

#include <basecomm>

#include "renown/global_chat_rules.inc"

// The API holds a poll for 25 seconds: the request waits a little longer.
#define RENOWN_GLOBAL_CHAT_POLL_TIMEOUT 40
// An answer with no lines sooner than this was not held: wait before asking.
#define RENOWN_GLOBAL_CHAT_HELD_MIN 2.0

ConVar g_CvarRenownGlobalChat;
#if defined _ripext_included_
// The newest line this server has seen; empty to start from the newest.
char g_RenownGlobalChatLast[RENOWN_GLOBAL_CHAT_ID_LENGTH + 1];
// True while a poll is out.
bool g_RenownGlobalChatPending;
// When the poll that is out was sent, and whether it named a line.
float g_RenownGlobalChatAskedAt;
bool g_RenownGlobalChatAskedAfter;
// Failed polls in a row.
int g_RenownGlobalChatFailures;
Handle g_RenownGlobalChatRetryTimer;
#endif
// True while a merc's line waits for the API's answer.
bool g_RenownGlobalChatBusy[MAXPLAYERS + 1];
// The engine time from which a merc may send the next line.
float g_RenownGlobalChatNext[MAXPLAYERS + 1];
// True once the merc was told how to answer, on this connection.
bool g_RenownGlobalChatHinted[MAXPLAYERS + 1];

void InitRenownGlobalChat()
{
    g_CvarRenownGlobalChat = CreateConVar("renown_global_chat", "1", "Global chat with renown.tf and the other servers: !g <message> (1 on, 0 off)", FCVAR_NONE, true, 0.0, true, 1.0);
    g_CvarRenownGlobalChat.AddChangeHook(OnRenownGlobalChatCvarChanged);
    RegConsoleCmd("sm_g", Command_RenownGlobalChat, "Write in the Renown global chat: !g <message>");
    RegConsoleCmd("sm_global", Command_RenownGlobalChat, "Write in the Renown global chat: !global <message>");
    InitRenownGlobalChatRelay();
}

bool RenownGlobalChatOn()
{
    return g_CvarRenownGlobalChat == null || g_CvarRenownGlobalChat.BoolValue;
}

public void OnRenownGlobalChatCvarChanged(ConVar convar, const char[] oldValue, const char[] newValue)
{
    StartRenownGlobalChatPoll();
}

void RenownGlobalChatMapStart()
{
    // The other per-map chat state: who saw the bot lineup hint.
    ResetRenownChatLineupHints();
    StartRenownGlobalChatPoll();
}

// A merc joined: a clean slate for them, and lines to read from now on.
void ResetRenownGlobalChatClient(int client)
{
    g_RenownGlobalChatBusy[client] = false;
    g_RenownGlobalChatNext[client] = 0.0;
    g_RenownGlobalChatHinted[client] = false;
    StartRenownGlobalChatPoll();
}

stock int CountRenownGlobalChatReaders()
{
    int humans;
    for (int client = 1; client <= MaxClients; client++)
    {
        if (IsRenownChatTarget(client))
        {
            humans++;
        }
    }
    return humans;
}

// Prints one line of the global chat to every human here. name is empty for
// a system line. author is the writer's slot when they are on this server,
// else 0. Each of name, source, title and text is passed as an argument, so
// nothing in them is read as a format or a color. A long line is printed in
// pieces, each a whole chat message.
stock void PrintRenownGlobalChatLine(int author, const char[] rawName, const char[] rawSource, const char[] rawTitle, const char[] rawTitleHex, const char[] rawNameHex, const char[] rawNameHex2, const char[] rawText)
{
    char text[RENOWN_GLOBAL_CHAT_TEXT], name[RENOWN_GLOBAL_CHAT_NAME_BYTES + 1], source[RENOWN_GLOBAL_CHAT_SOURCE_BYTES + 1];
    char title[RENOWN_COSMETIC_TITLE_LENGTH], titleHex[8], nameHex[8], nameHex2[8];
    strcopy(text, sizeof(text), rawText);
    if (!CleanRenownGlobalChatText(text))
    {
        return;
    }
    CopyRenownGlobalChatName(rawName, name, sizeof(name), RENOWN_GLOBAL_CHAT_NAME_BYTES);
    CleanRenownGlobalChatText(name);
    CopyRenownGlobalChatName(rawSource, source, sizeof(source), RENOWN_GLOBAL_CHAT_SOURCE_BYTES);
    CleanRenownGlobalChatText(source);
    CopyRenownGlobalChatName(rawTitle, title, sizeof(title), RENOWN_COSMETIC_TITLE_LENGTH - 1);
    CopyRenownGlobalChatHex(rawTitleHex, titleHex, sizeof(titleHex));
    CopyRenownGlobalChatHex(rawNameHex, nameHex, sizeof(nameHex));
    CopyRenownGlobalChatHex(rawNameHex2, nameHex2, sizeof(nameHex2));

    int[] readers = new int[MaxClients];
    int total;
    for (int client = 1; client <= MaxClients; client++)
    {
        if (IsRenownChatTarget(client))
        {
            readers[total++] = client;
        }
    }
    char header[RENOWN_GLOBAL_CHAT_HEADER_LENGTH];
    FormatRenownGlobalChatHeader(source, title, titleHex, nameHex, name, header, sizeof(header), nameHex2);
    if (header[0] != '\0')
    {
        // The look only; the words stay out of the log.
        LogMessage("Global chat line from (%s) to %d: name \"%s\" %s%s%s, title \"%s\" %s", source, total, name, nameHex, nameHex2[0] != '\0' ? " " : "", nameHex2, title, titleHex);
    }
    // One byte for the \x01 every line starts with.
    int room = RENOWN_GLOBAL_CHAT_MESSAGE_BYTES - 1 - strlen(header);
    if (room < RENOWN_GLOBAL_CHAT_PIECE_MIN)
    {
        room = RENOWN_GLOBAL_CHAT_PIECE_MIN;
    }

    char piece[RENOWN_GLOBAL_CHAT_MESSAGE_BYTES + 1], line[RENOWN_GLOBAL_CHAT_MESSAGE_BYTES + 1];
    int length = strlen(text);
    int start = 0;
    bool first = true;
    while (start < length)
    {
        int end = RenownGlobalChatPieceEnd(text, start, room);
        int size = end - start + 1 < sizeof(piece) ? end - start + 1 : sizeof(piece);
        strcopy(piece, size, text[start]);
        FormatEx(line, sizeof(line), "\x01%s%s", first ? header : "", piece);
        SendRenownPlayerChat(readers, total, author, line);
        for (int index = 0; index < total; index++)
        {
            int client = readers[index];
            if (!g_RenownGlobalChatHinted[client])
            {
                g_RenownGlobalChatHinted[client] = true;
                RenownChat(client, "Type {cmd}!g <message>{reset} to chat on every server");
            }
        }
        first = false;
        start = end;
        while (start < length && text[start] == ' ')
        {
            start++;
        }
    }
}

// True while staff have this merc gagged on this server (SourceMod's
// basecomm). Without basecomm nobody is gagged.
bool IsRenownGagged(int client)
{
    return LibraryExists("basecomm") && IsClientInGame(client) && BaseComm_IsClientGagged(client);
}

public Action Command_RenownGlobalChat(int client, int args)
{
    if (client == 0)
    {
        RenownReply(client, "Global chat is in game only: {cmd}!g <message>{reset}");
        return Plugin_Handled;
    }
    if (!RenownGlobalChatOn())
    {
        RenownReply(client, "{error}Global chat is off on this server");
        return Plugin_Handled;
    }
    if (IsRenownGagged(client))
    {
        RenownReply(client, "{error}You are gagged on this server");
        return Plugin_Handled;
    }
    char text[RENOWN_GLOBAL_CHAT_TEXT];
    GetCmdArgString(text, sizeof(text));
    if (!CleanRenownGlobalChatText(text))
    {
        RenownReply(client, "Type {cmd}!g <message>{reset} to chat on every server");
        return Plugin_Handled;
    }
    SendRenownGlobalChat(client, text);
    return Plugin_Handled;
}

// Posts a merc's line to the API. The answer tells them how it went.
void SendRenownGlobalChat(int client, const char[] text)
{
#if defined _ripext_included_
    char url[256], token[256], serverId[64], steamId[32], name[MAX_NAME_LENGTH];
    if (!GetRenownServerEndpoint("/server-chat", url, sizeof(url), token, sizeof(token), serverId, sizeof(serverId)) || serverId[0] == '\0')
    {
        RenownReply(client, "{error}Global chat is not set up on this server");
        return;
    }
    if (!GetClientAuthId(client, AuthId_SteamID64, steamId, sizeof(steamId), true))
    {
        RenownReply(client, "{error}Steam has not confirmed your account yet");
        return;
    }
    float now = GetEngineTime();
    if (!CanRenownGlobalChatSend(g_RenownGlobalChatBusy[client], now, g_RenownGlobalChatNext[client]))
    {
        RenownReply(client, "{error}One line at a time");
        return;
    }
    g_RenownGlobalChatBusy[client] = true;
    g_RenownGlobalChatNext[client] = now + RENOWN_GLOBAL_CHAT_GAP;
    GetClientName(client, name, sizeof(name));
    CleanRenownRobotName(name);

    JSONObject payload = new JSONObject();
    payload.SetString("serverId", serverId);
    payload.SetString("steamId", steamId);
    payload.SetString("name", name);
    payload.SetString("text", text);
    SetRenownGlobalChatLook(payload, client);
    int classIndex = view_as<int>(TF2_GetPlayerClass(client));
    if (classIndex >= 1 && classIndex < sizeof(g_RenownClassIds))
    {
        payload.SetString("classId", g_RenownClassIds[classIndex]);
    }
    HTTPRequest request = NewRenownServerRequest(url, token);
    request.ConnectTimeout = 5;
    request.Timeout = 10;
    request.Post(payload, OnRenownGlobalChatPosted, GetClientUserId(client));
    delete payload;
#else
    #pragma unused text
    RenownReply(client, "{error}Global chat is not set up on this server");
#endif
}

// Asks the API for the lines written elsewhere, when somebody is here to
// read them and no request is out.
void StartRenownGlobalChatPoll()
{
#if defined _ripext_included_
    if (!ShouldRenownGlobalChatPoll(RenownGlobalChatOn(), CountRenownGlobalChatReaders(), g_RenownGlobalChatPending || g_RenownGlobalChatRetryTimer != null))
    {
        return;
    }
    char url[256], token[256], serverId[64];
    if (!GetRenownServerEndpoint("/server-chat/poll", url, sizeof(url), token, sizeof(token), serverId, sizeof(serverId)) || serverId[0] == '\0')
    {
        return;
    }
    HTTPRequest request = NewRenownServerRequest(url, token, false);
    request.AppendQueryParam("serverId", "%s", serverId);
    if (!IsRenownGlobalChatLastFresh(GetEngineTime(), g_RenownGlobalChatAskedAt))
    {
        // Nobody was here for a while: start from the newest line.
        g_RenownGlobalChatLast[0] = '\0';
    }
    // Only a real line id is named; without one the API answers the newest.
    g_RenownGlobalChatAskedAfter = IsRenownGlobalChatId(g_RenownGlobalChatLast);
    if (g_RenownGlobalChatAskedAfter)
    {
        request.AppendQueryParam("after", "%s", g_RenownGlobalChatLast);
    }
    request.SetHeader("Accept", "application/json");
    request.ConnectTimeout = 5;
    request.Timeout = RENOWN_GLOBAL_CHAT_POLL_TIMEOUT;
    g_RenownGlobalChatPending = true;
    g_RenownGlobalChatAskedAt = GetEngineTime();
    request.Get(OnRenownGlobalChatPolled, 0);
#endif
}

#if defined _ripext_included_
// The JSON object of an answer, or null when the body is not one.
JSONObject GetRenownGlobalChatAnswer(HTTPResponse response)
{
    char contentType[64];
    if (response.Status == HTTPStatus_Invalid || !IsRenownJsonContent(response, contentType, sizeof(contentType)))
    {
        return null;
    }
    return view_as<JSONObject>(response.Data);
}

// The merc's look in this server's chat, for the other servers to draw the
// same: their title and its colour, and their name paint or team colour.
void SetRenownGlobalChatLook(JSONObject payload, int client)
{
    char title[RENOWN_COSMETIC_TITLE_LENGTH], titleHex[8], nameHex[8], nameHex2[8];
    if (g_CvarRenownCosmeticsChat != null && g_CvarRenownCosmeticsChat.BoolValue)
    {
        GetRenownCosmeticChatLook(client, title, sizeof(title), titleHex, sizeof(titleHex), nameHex, sizeof(nameHex));
        GetRenownCosmeticNameHex2(client, nameHex2, sizeof(nameHex2));
    }
    StripRenownCosmeticControls(title);
    if (title[0] != '\0')
    {
        payload.SetString("title", title);
        payload.SetString("titleColor", titleHex);
    }
    if (nameHex[0] == '\0')
    {
        GetRenownChatTeamHex(GetClientTeam(client), nameHex, sizeof(nameHex));
    }
    payload.SetString("nameColor", nameHex);
    if (nameHex2[0] != '\0')
    {
        payload.SetString("nameColor2", nameHex2);
    }
}

// A text value of an answer, or empty when it has none.
void GetRenownGlobalChatField(JSONObject line, const char[] key, char[] value, int maxlen)
{
    if (!HasRenownJsonValue(line, key) || !line.GetString(key, value, maxlen))
    {
        value[0] = '\0';
    }
}

// Prints one line object of the API: { name, source, system, text } and the
// writer's look, { nameColor, nameColor2, title, titleColor }, when their server
// sent it.
void PrintRenownGlobalChatAnswerLine(JSONObject line, int author)
{
    char name[MAX_NAME_LENGTH * 2], source[MAX_NAME_LENGTH * 2], text[RENOWN_GLOBAL_CHAT_TEXT];
    char title[RENOWN_COSMETIC_TITLE_LENGTH * 4], titleHex[16], nameHex[16], nameHex2[16];
    GetRenownGlobalChatField(line, "text", text, sizeof(text));
    if (text[0] == '\0')
    {
        return;
    }
    GetRenownGlobalChatField(line, "name", name, sizeof(name));
    GetRenownGlobalChatField(line, "source", source, sizeof(source));
    GetRenownGlobalChatField(line, "title", title, sizeof(title));
    GetRenownGlobalChatField(line, "titleColor", titleHex, sizeof(titleHex));
    GetRenownGlobalChatField(line, "nameColor", nameHex, sizeof(nameHex));
    // Only a two-colour paint has it; an older API or plugin sends none.
    GetRenownGlobalChatField(line, "nameColor2", nameHex2, sizeof(nameHex2));
    if (GetRenownJsonBool(line, "system"))
    {
        // A system line has no writer and no place.
        name[0] = '\0';
        source[0] = '\0';
    }
    PrintRenownGlobalChatLine(author, name, source, title, titleHex, nameHex, nameHex2, text);
}

public void OnRenownGlobalChatPosted(HTTPResponse response, any userId)
{
    int client = GetClientOfUserId(userId);
    if (client > 0)
    {
        g_RenownGlobalChatBusy[client] = false;
    }
    JSONObject root = GetRenownGlobalChatAnswer(response);
    if (root != null && IsRenownHttpSuccess(response) && HasRenownJsonValue(root, "line"))
    {
        // The API took it. The poll leaves this server's own lines out, so
        // it is printed here.
        JSONObject line = view_as<JSONObject>(root.Get("line"));
        PrintRenownGlobalChatAnswerLine(line, client);
        delete line;
        return;
    }
    if (client <= 0)
    {
        return;
    }
    // Refused: the API says why (muted, banned, too fast, too long, a word).
    char reason[192];
    if (root != null && response.Status >= HTTPStatus_BadRequest && response.Status < HTTPStatus_InternalServerError
        && HasRenownJsonValue(root, "error") && root.GetString("error", reason, sizeof(reason)) && CleanRenownGlobalChatText(reason))
    {
        RenownChat(client, "{error}%s", reason);
        return;
    }
    LogError("Renown global chat line failed with HTTP status %d", response.Status);
    RenownChat(client, "Line not sent: {error}global chat did not answer");
}

// Waits before the next poll after a failure or an answer that was not held.
void RetryRenownGlobalChatPoll(float delay)
{
    if (g_RenownGlobalChatRetryTimer == null)
    {
        g_RenownGlobalChatRetryTimer = CreateTimer(delay, Timer_RenownGlobalChatRetry);
    }
}

public Action Timer_RenownGlobalChatRetry(Handle timer)
{
    g_RenownGlobalChatRetryTimer = null;
    StartRenownGlobalChatPoll();
    return Plugin_Stop;
}

public void OnRenownGlobalChatPolled(HTTPResponse response, any value)
{
    g_RenownGlobalChatPending = false;
    bool askedAfter = g_RenownGlobalChatAskedAfter;
    float took = GetEngineTime() - g_RenownGlobalChatAskedAt;
    JSONObject root = GetRenownGlobalChatAnswer(response);
    if (root == null || !IsRenownHttpSuccess(response))
    {
        g_RenownGlobalChatFailures++;
        if (g_RenownGlobalChatFailures == 1)
        {
            LogError("Renown global chat poll failed with HTTP status %d; trying again", response.Status);
        }
        if (response.Status == HTTPStatus_BadRequest)
        {
            // The API does not know the line this server named: start over.
            g_RenownGlobalChatLast[0] = '\0';
        }
        RetryRenownGlobalChatPoll(RenownGlobalChatRetryDelay(g_RenownGlobalChatFailures));
        return;
    }
    g_RenownGlobalChatFailures = 0;
    if (askedAfter && CountRenownGlobalChatReaders() == 0)
    {
        // Nobody is in the game: a map change, or the server is empty. The
        // last line read stays, so the next poll asks for these lines again.
        return;
    }
    char last[RENOWN_GLOBAL_CHAT_ID_LENGTH + 4];
    if (HasRenownJsonValue(root, "last") && root.GetString("last", last, sizeof(last)) && IsRenownGlobalChatId(last))
    {
        strcopy(g_RenownGlobalChatLast, sizeof(g_RenownGlobalChatLast), last);
    }
    int shown;
    JSONArray lines = GetRenownJsonList(root, "lines");
    if (lines != null)
    {
        // Turned off while the request was out: its lines are not printed.
        for (int index = 0; RenownGlobalChatOn() && index < lines.Length; index++)
        {
            if (lines.IsNull(index))
            {
                continue;
            }
            JSONObject line = view_as<JSONObject>(lines.Get(index));
            PrintRenownGlobalChatAnswerLine(line, 0);
            delete line;
            shown++;
        }
        delete lines;
    }
    if (askedAfter && shown == 0 && took < RENOWN_GLOBAL_CHAT_HELD_MIN)
    {
        // Empty at once: something between this server and the API does not
        // hold requests. Ask at a slow pace instead of in a loop.
        RetryRenownGlobalChatPoll(RENOWN_GLOBAL_CHAT_RETRY_MIN);
        return;
    }
    StartRenownGlobalChatPoll();
}
#endif

#include "renown/global_chat_relay.inc"
#include "renown/global_chat_tests.inc"
