#if defined _RENOWN_CHAT_INCLUDED
    #endinput
#endif
#define _RENOWN_CHAT_INCLUDED

// One chat voice for every player-facing Renown line.
//
// Format strings may use these tokens. They are replaced in the format string
// before any argument is formatted, so a player or contract name can never
// inject a color:
//   {value}  numbers, rewards and names of things the player earned
//   {error}  the reason something did not happen
//   {reset}  back to the normal chat color
//   {ahead}  a run timer split or time ahead of the one it is compared to
//   {behind} a run timer split or time behind it
//   {gold}   a new record
// TF2 only applies color bytes when the message starts with one, so every
// line starts with \x01 before the gold prefix.
#define RENOWN_CHAT_PREFIX "\x01\x07D4A017[Renown]\x01 "
#define RENOWN_CHAT_PLAIN_PREFIX "[Renown] "
#define RENOWN_CHAT_VALUE "\x0799CC66"
#define RENOWN_CHAT_ERROR "\x07FF6B5B"
#define RENOWN_CHAT_AHEAD "\x0740FF60"
#define RENOWN_CHAT_BEHIND "\x07FF4848"
#define RENOWN_CHAT_GOLD "\x07FFD700"
#define RENOWN_CHAT_RESET "\x01"
#define RENOWN_CHAT_LENGTH 512

void RenownChatPrepareFormat(const char[] format, char[] prepared, int maxlen, bool colored)
{
    strcopy(prepared, maxlen, format);
    ReplaceString(prepared, maxlen, "{value}", colored ? RENOWN_CHAT_VALUE : "");
    ReplaceString(prepared, maxlen, "{error}", colored ? RENOWN_CHAT_ERROR : "");
    ReplaceString(prepared, maxlen, "{ahead}", colored ? RENOWN_CHAT_AHEAD : "");
    ReplaceString(prepared, maxlen, "{behind}", colored ? RENOWN_CHAT_BEHIND : "");
    ReplaceString(prepared, maxlen, "{gold}", colored ? RENOWN_CHAT_GOLD : "");
    ReplaceString(prepared, maxlen, "{reset}", colored ? RENOWN_CHAT_RESET : "");
}

// Text from the API or a player, made safe to pass as a chat argument: braces
// become parentheses so it shows as text, never as a color token. A stock:
// a build without REST in Pawn has no API text to clean.
stock void CleanRenownChatText(char[] text, int maxlen)
{
    ReplaceString(text, maxlen, "{", "(");
    ReplaceString(text, maxlen, "}", ")");
}

bool IsRenownChatTarget(int client)
{
    return client >= 1 && client <= MaxClients && IsClientInGame(client) && !IsFakeClient(client);
}

// Sends one colored line to one player's chat.
void RenownChat(int client, const char[] format, any ...)
{
    if (!IsRenownChatTarget(client))
    {
        return;
    }
    char prepared[RENOWN_CHAT_LENGTH], text[RENOWN_CHAT_LENGTH];
    RenownChatPrepareFormat(format, prepared, sizeof(prepared), true);
    SetGlobalTransTarget(client);
    VFormat(text, sizeof(text), prepared, 3);
    PrintToChat(client, "%s%s", RENOWN_CHAT_PREFIX, text);
}

// Sends one colored line to every human in the server.
void RenownChatAll(const char[] format, any ...)
{
    char prepared[RENOWN_CHAT_LENGTH], text[RENOWN_CHAT_LENGTH];
    RenownChatPrepareFormat(format, prepared, sizeof(prepared), true);
    for (int client = 1; client <= MaxClients; client++)
    {
        if (!IsRenownChatTarget(client))
        {
            continue;
        }
        SetGlobalTransTarget(client);
        VFormat(text, sizeof(text), prepared, 2);
        PrintToChat(client, "%s%s", RENOWN_CHAT_PREFIX, text);
    }
}

// Answers a command. Players who typed it in chat get the colored line; the
// server console, rcon and a player's own console get plain text through
// ReplyToCommand so the answer lands where the command came from.
void RenownReply(int client, const char[] format, any ...)
{
    bool colored = IsRenownChatTarget(client) && GetCmdReplySource() == SM_REPLY_TO_CHAT;
    char prepared[RENOWN_CHAT_LENGTH], text[RENOWN_CHAT_LENGTH];
    RenownChatPrepareFormat(format, prepared, sizeof(prepared), colored);
    SetGlobalTransTarget(client >= 1 && client <= MaxClients ? client : LANG_SERVER);
    VFormat(text, sizeof(text), prepared, 3);
    if (colored)
    {
        PrintToChat(client, "%s%s", RENOWN_CHAT_PREFIX, text);
        return;
    }
    ReplyToCommand(client, "%s%s", RENOWN_CHAT_PLAIN_PREFIX, text);
}

// Shared actions (crafting, buying) run from both a command and a menu. A
// command answers like RenownReply; a menu click answers in chat.
void RenownSay(int client, bool asReply, const char[] format, any ...)
{
    bool colored = IsRenownChatTarget(client) && (!asReply || GetCmdReplySource() == SM_REPLY_TO_CHAT);
    if (!asReply && !colored)
    {
        return;
    }
    char prepared[RENOWN_CHAT_LENGTH], text[RENOWN_CHAT_LENGTH];
    RenownChatPrepareFormat(format, prepared, sizeof(prepared), colored);
    SetGlobalTransTarget(client >= 1 && client <= MaxClients ? client : LANG_SERVER);
    VFormat(text, sizeof(text), prepared, 4);
    if (colored)
    {
        PrintToChat(client, "%s%s", RENOWN_CHAT_PREFIX, text);
        return;
    }
    ReplyToCommand(client, "%s%s", RENOWN_CHAT_PLAIN_PREFIX, text);
}

// Plays a sound that is already precached in PrecacheRenownSounds to one
// human player only.
void RenownPlayClientSound(int client, const char[] sound)
{
    if (IsRenownChatTarget(client))
    {
        EmitSoundToClient(client, sound);
    }
}
