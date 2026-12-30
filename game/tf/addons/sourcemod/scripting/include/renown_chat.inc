#if defined _renown_chat_included
    #endinput
#endif
#define _renown_chat_included

#include <renown_colours>

// Renown's one chat voice. Every server line on Missions, Expeditions and
// Attack on Teufort prints through these helpers: the Renown plugin, the
// third-party plugins Renown builds from source (they include this file),
// and, through renown/chat_filter.inc, the plugins Renown ships prebuilt.
//
// The look, TF2-native and the same as renown.tf. No tag in front of a
// line: the message alone, so chat stays clean.
//   !renown          commands and links, in TF2's BLU chat blue (#99CCFF;
//                    on the site BLU is links too)
//   250 XP           a reward, in its TF2 quality: XP in Unique gold,
//                    Australium bars in Unique gold, titles in Strange, a token
//                    in its grade (Freelance blue...). One map for game and
//                    site: game-data tf2-colours.ts, written to
//                    renown_colours.inc
//   wave 3           other highlights: numbers, names of things, in
//                    green (#99CC66)
//   can't            the reason something failed, in TF2's RED chat red
//   everything else  TF2's own chat colour (\x01)
//
// Copy rules (docs/internal/chat-style.md has the long form):
//   - one line: the text fits TF2's default chat width, about 56
//     characters with names and numbers filled in. tools/check-chat-lines.ts
//     checks every line in the repo.
//   - one idea per line, plain words, no trailing period, no exclamation marks
//   - a command is always {cmd}!name{reset}; a link is a short renown.tf path,
//     never a query string
//   - internal and debug notes never reach players: RenownChatLog
//
// Format tokens, replaced in the format string before the arguments are
// formatted, so a player or contract name can never inject a colour:
//   {cmd}    a command or a link
//   {value}  a highlight that is not a reward: numbers, names of things
//   {xp} {spell} {item} {title} {collectors} {community}
//            a reward, in the TF2 quality that kind of reward wears
//   {freelance} ... {elite}, {unique} ... {valve}, {titan}
//            one TF2 grade or quality by name, or Titan blue
//   {grade}  a grade known only at run time: RenownGradeFormat
//   {error}  the reason something did not happen
//   {ahead}  a run timer split ahead of the one it is compared to
//   {behind} a run timer split behind it
//   {gold}   a new record
//   {reset}  back to the normal chat colour
// TF2 only applies colour bytes when a message starts with one, so every
// line starts with \x01. The second one shows nothing: it tells the chat
// filter that the line is Renown's own (renown/chat_filter.inc). The plain
// prefix marks Renown's answers in a console and the server log only, never
// in chat.

#define RENOWN_CHAT_PREFIX "\x01\x01"
#define RENOWN_CHAT_PLAIN_PREFIX "Renown: "
#define RENOWN_CHAT_CMD "\x0799CCFF"
#define RENOWN_CHAT_VALUE "\x0799CC66"
#define RENOWN_CHAT_ERROR "\x07FF4040"
#define RENOWN_CHAT_AHEAD "\x0799CC66"
#define RENOWN_CHAT_BEHIND "\x07FF4040"
#define RENOWN_CHAT_GOLD "\x07E7B53B"
#define RENOWN_CHAT_RESET "\x01"
#define RENOWN_CHAT_LENGTH 512

stock void RenownChatPrepareFormat(const char[] format, char[] prepared, int maxlen, bool colored)
{
    strcopy(prepared, maxlen, format);
    ReplaceString(prepared, maxlen, "{cmd}", colored ? RENOWN_CHAT_CMD : "");
    ReplaceString(prepared, maxlen, "{value}", colored ? RENOWN_CHAT_VALUE : "");
    ReplaceString(prepared, maxlen, "{error}", colored ? RENOWN_CHAT_ERROR : "");
    ReplaceString(prepared, maxlen, "{ahead}", colored ? RENOWN_CHAT_AHEAD : "");
    ReplaceString(prepared, maxlen, "{behind}", colored ? RENOWN_CHAT_BEHIND : "");
    ReplaceString(prepared, maxlen, "{gold}", colored ? RENOWN_CHAT_GOLD : "");
    ReplaceString(prepared, maxlen, "{reset}", colored ? RENOWN_CHAT_RESET : "");
    RenownChatColourTokens(prepared, maxlen, colored);
}

// A format whose colour is a grade known at run time: "{grade}" becomes that
// grade's token ("freelance" gives "{freelance}"), so the line still goes
// through the chat helpers and still prints plain where colour cannot show.
stock void RenownGradeFormat(const char[] grade, const char[] format, char[] out, int maxlen)
{
    char token[24];
    FormatEx(token, sizeof(token), "{%s}", grade);
    strcopy(out, maxlen, format);
    ReplaceString(out, maxlen, "{grade}", token);
}

// Text from the API or a player, made safe to pass as a chat argument: braces
// become parentheses so it shows as text, never as a colour token.
stock void CleanRenownChatText(char[] text, int maxlen)
{
    ReplaceString(text, maxlen, "{", "(");
    ReplaceString(text, maxlen, "}", ")");
}

stock bool IsRenownChatTarget(int client)
{
    return client >= 1 && client <= MaxClients && IsClientInGame(client) && !IsFakeClient(client);
}

#if defined RENOWN_TESTS
// Test builds only: a unit test names a merc slot here to have its chat
// lines echoed with no bot in the slot.
int g_RenownChatEchoSlot = 0;

// Test builds only: every chat line also goes to the server console as
// "[RENOWN CHAT] ...", colours shown as {#RRGGBB} and {default}, so a
// self-test played by bot mercs keeps a record of what players would see.
stock void RenownChatEcho(const char[] line)
{
    char shown[RENOWN_CHAT_LENGTH * 2];
    int out = 0;
    for (int i = 0; line[i] != '\0' && out < sizeof(shown) - 12; i++)
    {
        if (line[i] == '\x01')
        {
            out += strcopy(shown[out], sizeof(shown) - out, "{default}");
        }
        else if (line[i] == '\x07' && strlen(line[i]) >= 7)
        {
            out += FormatEx(shown[out], sizeof(shown) - out, "{#%c%c%c%c%c%c}", line[i + 1], line[i + 2], line[i + 3], line[i + 4], line[i + 5], line[i + 6]);
            i += 6;
        }
        else
        {
            shown[out++] = line[i];
        }
    }
    shown[out] = '\0';
    PrintToServer("[RENOWN CHAT] %s", shown);
}
#endif

// One coloured line to one player's chat.
stock void RenownChat(int client, const char[] format, any ...)
{
#if defined RENOWN_TESTS
    if (client >= 1 && client <= MaxClients && (client == g_RenownChatEchoSlot || (IsClientInGame(client) && IsFakeClient(client))))
    {
        char preparedEcho[RENOWN_CHAT_LENGTH], textEcho[RENOWN_CHAT_LENGTH];
        RenownChatPrepareFormat(format, preparedEcho, sizeof(preparedEcho), true);
        SetGlobalTransTarget(LANG_SERVER);
        VFormat(textEcho, sizeof(textEcho), preparedEcho, 3);
        Format(textEcho, sizeof(textEcho), "%s%s", RENOWN_CHAT_PREFIX, textEcho);
        RenownChatEcho(textEcho);
    }
#endif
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

// One coloured line to every human in the server.
stock void RenownChatAll(const char[] format, any ...)
{
    char prepared[RENOWN_CHAT_LENGTH], text[RENOWN_CHAT_LENGTH];
    RenownChatPrepareFormat(format, prepared, sizeof(prepared), true);
#if defined RENOWN_TESTS
    SetGlobalTransTarget(LANG_SERVER);
    VFormat(text, sizeof(text), prepared, 2);
    Format(text, sizeof(text), "%s%s", RENOWN_CHAT_PREFIX, text);
    RenownChatEcho(text);
#endif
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

// One coloured line to every human on one team.
stock void RenownChatTeam(int team, const char[] format, any ...)
{
    char prepared[RENOWN_CHAT_LENGTH], text[RENOWN_CHAT_LENGTH];
    RenownChatPrepareFormat(format, prepared, sizeof(prepared), true);
#if defined RENOWN_TESTS
    SetGlobalTransTarget(LANG_SERVER);
    VFormat(text, sizeof(text), prepared, 3);
    Format(text, sizeof(text), "%s%s", RENOWN_CHAT_PREFIX, text);
    RenownChatEcho(text);
#endif
    for (int client = 1; client <= MaxClients; client++)
    {
        if (!IsRenownChatTarget(client) || GetClientTeam(client) != team)
        {
            continue;
        }
        SetGlobalTransTarget(client);
        VFormat(text, sizeof(text), prepared, 3);
        PrintToChat(client, "%s%s", RENOWN_CHAT_PREFIX, text);
    }
}

// Answers a command. Players who typed it in chat get the coloured line; the
// server console, rcon and a player's own console get plain text through
// ReplyToCommand so the answer lands where the command came from.
stock void RenownReply(int client, const char[] format, any ...)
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
stock void RenownSay(int client, bool asReply, const char[] format, any ...)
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

// Long or technical answers (lists, usage, debug dumps) go to the console of
// whoever asked, plain, with no length limit. In chat they would wrap.
stock void RenownConsole(int client, const char[] format, any ...)
{
    char prepared[RENOWN_CHAT_LENGTH], text[RENOWN_CHAT_LENGTH];
    RenownChatPrepareFormat(format, prepared, sizeof(prepared), false);
    SetGlobalTransTarget(client >= 1 && client <= MaxClients ? client : LANG_SERVER);
    VFormat(text, sizeof(text), prepared, 3);
    if (client >= 1 && client <= MaxClients && IsClientInGame(client) && !IsFakeClient(client))
    {
        PrintToConsole(client, "%s%s", RENOWN_CHAT_PLAIN_PREFIX, text);
        return;
    }
    PrintToServer("%s%s", RENOWN_CHAT_PLAIN_PREFIX, text);
}

// Internal and debug notes: never in a player's chat. They go to the server
// log and to the console of admins with the given flags in game.
stock void RenownChatLog(int adminFlags, const char[] format, any ...)
{
    char prepared[RENOWN_CHAT_LENGTH], text[RENOWN_CHAT_LENGTH];
    RenownChatPrepareFormat(format, prepared, sizeof(prepared), false);
    SetGlobalTransTarget(LANG_SERVER);
    VFormat(text, sizeof(text), prepared, 3);
    LogMessage("%s", text);
    for (int client = 1; client <= MaxClients; client++)
    {
        if (IsRenownChatTarget(client) && CheckCommandAccess(client, "renown_chat_admin_notes", adminFlags, true))
        {
            PrintToConsole(client, "%s%s", RENOWN_CHAT_PLAIN_PREFIX, text);
        }
    }
}
