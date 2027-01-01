#if defined _RENOWN_GLOBAL_CHAT_RELAY_INCLUDED
    #endinput
#endif
#define _RENOWN_GLOBAL_CHAT_RELAY_INCLUDED

// The match's own chat on renown.tf (routes/chat-game.ts). Included from
// global_chat.inc.
//
// A merc's ordinary public line ("say": not team chat, not a !command) also
// goes to the global chat, marked "local". The site shows it under this
// server's name; the other servers do not print it, so a match's chat stays
// its own and only !g reaches every server. The API's checks still apply
// (mutes and bans, the rate limit, the word filter): a line it refuses is
// just not shown on the site, and the merc is not told, since they only
// talked in their match. renown_global_chat_relay 0 (or renown_global_chat 0)
// turns it off.

ConVar g_CvarRenownGlobalChatRelay;
#if defined _ripext_included_
// Failed posts in a row, so a dead link is logged once, not every line.
int g_RenownGlobalChatRelayFailures;
#endif

void InitRenownGlobalChatRelay()
{
    g_CvarRenownGlobalChatRelay = CreateConVar("renown_global_chat_relay", "1", "Show this server's public chat on renown.tf's global chat (1 on, 0 off)", FCVAR_NONE, true, 0.0, true, 1.0);
}

// Whether a cleaned public line goes to the site: "say" only, and not a
// chat command (!renown, /g, @admin).
stock bool ShouldRenownRelayChat(const char[] command, const char[] text)
{
    if (!StrEqual(command, "say", false) || text[0] == '\0')
    {
        return false;
    }
    return text[0] != '!' && text[0] != '/' && text[0] != '@';
}

public void OnClientSayCommand_Post(int client, const char[] command, const char[] sArgs)
{
    if (client < 1 || client > MaxClients || !IsClientInGame(client) || IsFakeClient(client))
    {
        return;
    }
    if (!RenownGlobalChatOn() || g_CvarRenownGlobalChatRelay == null || !g_CvarRenownGlobalChatRelay.BoolValue)
    {
        return;
    }
    char text[RENOWN_GLOBAL_CHAT_TEXT];
    strcopy(text, sizeof(text), sArgs);
    if (!CleanRenownGlobalChatText(text) || !ShouldRenownRelayChat(command, text))
    {
        return;
    }
    RelayRenownGlobalChat(client, text);
}

// Posts the line with "local". Nothing is printed here: the merc's match
// already saw it.
void RelayRenownGlobalChat(int client, const char[] text)
{
#if defined _ripext_included_
    char url[256], token[256], serverId[64], steamId[32], name[MAX_NAME_LENGTH];
    if (!GetRenownServerEndpoint("/server-chat", url, sizeof(url), token, sizeof(token), serverId, sizeof(serverId)) || serverId[0] == '\0')
    {
        return;
    }
    if (!GetClientAuthId(client, AuthId_SteamID64, steamId, sizeof(steamId), true))
    {
        return;
    }
    GetClientName(client, name, sizeof(name));
    CleanRenownRobotName(name);
    JSONObject payload = new JSONObject();
    payload.SetString("serverId", serverId);
    payload.SetString("steamId", steamId);
    payload.SetString("name", name);
    payload.SetString("text", text);
    payload.SetBool("local", true);
    int classIndex = view_as<int>(TF2_GetPlayerClass(client));
    if (classIndex >= 1 && classIndex < sizeof(g_RenownClassIds))
    {
        payload.SetString("classId", g_RenownClassIds[classIndex]);
    }
    HTTPRequest request = NewRenownServerRequest(url, token);
    request.ConnectTimeout = 5;
    request.Timeout = 10;
    request.Post(payload, OnRenownGlobalChatRelayed, 0);
    delete payload;
#else
    #pragma unused client, text
#endif
}

#if defined _ripext_included_
public void OnRenownGlobalChatRelayed(HTTPResponse response, any value)
{
    // Taken, or refused for the merc (mute, rate, word): nothing to say.
    if (response.Status != HTTPStatus_Invalid && response.Status < HTTPStatus_InternalServerError)
    {
        g_RenownGlobalChatRelayFailures = 0;
        return;
    }
    g_RenownGlobalChatRelayFailures++;
    if (g_RenownGlobalChatRelayFailures == 1)
    {
        LogError("Renown global chat: a match chat line failed with HTTP status %d", response.Status);
    }
}
#endif
