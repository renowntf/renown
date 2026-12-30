#if defined _RENOWN_CHAT_FILTER_INCLUDED
    #endinput
#endif
#define _RENOWN_CHAT_FILTER_INCLUDED

#include <regex>

// One chat voice for the plugins Renown ships prebuilt or pinned: Attack on
// Teufort, Defender TFBots (BotManager), SourceMod's own lines and anything
// an owner adds. Their server lines are caught on the way out (the SayText,
// SayText2 and TextMsg user messages), then:
//   - Attack on Teufort's and BotManager's lines are rewritten short
//     (g_RenownChatRewrites) and go out again without their tag;
//   - a BotManager line with no rewrite, and any debug tag ("[Timer_X]",
//     "[OnSomething]"), is an internal note: server log and admin console
//     only (RenownChatLog), never a player's chat;
//   - bot lineup notices have their own limits (chat_lineup.inc);
//   - any other "[Tag] " line keeps its words and loses its tag;
//   - the same line to the same player within RENOWN_CHAT_FILTER_REPEAT
//     seconds is dropped, so nothing stacks.
// Players' own chat (TF_Chat_*) and the engine's localized lines (#...) are
// never touched. Server-side only: nothing a client runs changes.

#define RENOWN_CHAT_FILTER_REPEAT 10.0
#define RENOWN_CHAT_FILTER_TAG 48
#define RENOWN_CHAT_FILTER_PRINTTALK 3

#include "renown/chat_lineup.inc"

ConVar g_CvarRenownChatFilter;
char g_RenownChatLastLine[MAXPLAYERS + 1][RENOWN_CHAT_LENGTH];
float g_RenownChatLastAt[MAXPLAYERS + 1];
char g_RenownChatLastNote[RENOWN_CHAT_LENGTH];
float g_RenownChatLastNoteAt;

// Tags whose lines are internal unless a rewrite below makes one a player
// line.
char g_RenownChatQuietTags[][] =
{
    "BotManager",
    "DefenderBots",
    "Debug",
};

// {tag, pattern, line}. The pattern runs on the text after "[Tag] " with a
// trailing period dropped; $1..$3 are its groups. An empty line means the
// text is an internal note: log only.
char g_RenownChatRewrites[][][] =
{
    // Attack on Teufort 1.1.2
    {"AOT", "^Attack with the robots: type !blu to join BLU.*$", "{cmd}!blu{reset} to play the robots, {cmd}!red{reset} to defend"},
    {"AOT", "^Wave won! The payload cart goes back to the start for the next wave$", "Wave won: the cart resets for the next wave"},
    {"AOT", "^RED readies up and starts the wave: (\\d+) of (\\d+) RED players are ready$", "RED starts the wave: {value}$1 of $2{reset} ready"},
    {"AOT", "^RED is full \\(.*\\)$", "{error}RED is full"},
    {"AOT", "^!blu works on Mann vs\\. Machine maps only$", "{cmd}!blu{reset} works on MvM maps only"},
    {"AOT", "^The answer is in your console$", "Sent to your console"},
    {"AOT", "^No AOT runtime on this map$", "Attack on Teufort is not on this map"},
    {"AOT", "^This map does not run Attack on Teufort$", "Attack on Teufort is not on this map"},
    {"AOT", "^This map does not run AOT missions$", "This map has no Attack on Teufort missions"},
    {"AOT", "^(.+) is already running$", "{value}$1{reset} is already running"},
    {"AOT", "^(.+) is not a mission .+ can run\\..*$", "{value}$1{reset} is not a mission on this map"},
    {"AOT", "^(.+) could not be loaded; the mission stays\\..*$", "{error}$1 did not load{reset}, the mission stays"},
    {"AOT", "^(.+) could not be loaded; .*$", "{error}$1 did not load"},
    {"AOT", "^.+ switched the mission to (.+)$", "Mission now {value}$1"},
    {"AOT", "^The mission is now (.+)$", "Mission now {value}$1"},
    {"AOT", "^Mission: (.+)$", "Mission now {value}$1"},
    {"AOT", "^Mission votes are off on this server$", "Mission votes are off here"},
    {"AOT", "^The mission can change only between waves$", "The mission changes between waves only"},
    {"AOT", "^Wait (\\d+) seconds before the next vote$", "Next mission vote in {value}$1 s"},
    {"AOT", "^.+ asks to switch the mission to (.+): vote in the menu$", "Vote for {value}$1{reset} in the menu"},
    {"AOT", "^The mission vote ended without a result; the mission stays$", "No vote result, the mission stays"},
    {"AOT", "^The mission vote failed: (\\d+)% yes, (\\d+)% needed$", "Vote failed: {value}$1% yes{reset}, $2% needed"},
    {"AOT", "^The mission vote passed: (\\d+)% yes$", "Vote passed: {value}$1% yes"},
    {"AOT", "^A wave began during the vote: the mission switches when it ends$", "The mission switches after this wave"},
    {"AOT", "^sm_mission is a menu for players.*$", "{cmd}!mission{reset} is a player menu"},
    {"AOT", "^Tank route on .*$", ""},
    // Defender TFBots: the lines a player can act on. The rest is log only.
    {"BotManager", "^Use command !viewbotlineup to view the next bot team composition$", RENOWN_CHAT_LINEUP_HINT},
    {"BotManager", "^More players are required$", "Need more players to start the wave"},
    {"BotManager", "^You're going too fast!?$", "{error}Too fast{reset}, try again in a moment"},
    {"BotManager", "^Your team is not allowed to use this$", "{error}Not for your team"},
    {"BotManager", "^You cannot use this command on this team$", "{error}Not for your team"},
    {"BotManager", "^You cannot use this with players on RED team$", "{error}Not while players are on RED"},
    {"BotManager", "^You cannot start the bots at this time$", "{error}Bots can't start right now"},
    {"BotManager", "^This can only be used between waves$", "{error}Between waves only"},
    {"BotManager", "^This (is currently not allowed|cannot be used at this time)$", "{error}Not available right now"},
    {"BotManager", "^Bots are already enabled for this round$", "Bots are already on this round"},
    {"BotManager", "^The bots aren't here, dummy$", "No bots in this game"},
};
Regex g_RenownChatRewriteRegex[sizeof(g_RenownChatRewrites)];

// Internal lines another plugin prints with no tag, by how they end: log
// only. Defender TFBots names the merc choosing the bot lineup this way.
char g_RenownChatQuietEndings[][] =
{
    " is choosing the current bot team lineup.",
};

bool IsRenownChatQuietLine(const char[] plain)
{
    int length = strlen(plain);
    for (int index = 0; index < sizeof(g_RenownChatQuietEndings); index++)
    {
        int ending = strlen(g_RenownChatQuietEndings[index]);
        if (length > ending && StrEqual(plain[length - ending], g_RenownChatQuietEndings[index]))
        {
            return true;
        }
    }
    return false;
}

void InitRenownChatFilter()
{
    g_CvarRenownChatFilter = CreateConVar("renown_chat_filter", "1", "Restyle other plugins' chat lines into Renown's voice and keep internal notes out of player chat (1/0)", _, true, 0.0, true, 1.0);
    for (int index = 0; index < sizeof(g_RenownChatRewrites); index++)
    {
        g_RenownChatRewriteRegex[index] = new Regex(g_RenownChatRewrites[index][1]);
    }
    if (GetUserMessageType() != UM_BitBuf)
    {
        return;
    }
    UserMsg sayText = GetUserMessageId("SayText");
    UserMsg sayText2 = GetUserMessageId("SayText2");
    UserMsg textMsg = GetUserMessageId("TextMsg");
    if (sayText != INVALID_MESSAGE_ID)
    {
        HookUserMessage(sayText, OnRenownChatFilterSayText, true);
    }
    if (sayText2 != INVALID_MESSAGE_ID)
    {
        HookUserMessage(sayText2, OnRenownChatFilterSayText2, true);
    }
    if (textMsg != INVALID_MESSAGE_ID)
    {
        HookUserMessage(textMsg, OnRenownChatFilterTextMsg, true);
    }
}

void ResetRenownChatFilterClient(int client)
{
    if (client >= 1 && client <= MaxClients)
    {
        g_RenownChatLastLine[client][0] = '\0';
        g_RenownChatLastAt[client] = 0.0;
    }
}

// ---------------------------------------------------------------- pure rules

// Drops TF2 colour bytes (\x01-\x06, \x07RRGGBB, \x08RRGGBBAA), the line
// break SourceMod adds, and spaces at both ends.
void StripRenownChatColors(const char[] text, char[] plain, int maxlen)
{
    int out = 0;
    for (int index = 0; text[index] != '\0' && out < maxlen - 1; index++)
    {
        int c = text[index];
        if (c == 7 || c == 8)
        {
            int skip = c == 7 ? 6 : 8;
            for (int step = 0; step < skip && text[index + 1] != '\0'; step++)
            {
                index++;
            }
            continue;
        }
        if (c > 0 && c < ' ')
        {
            continue;
        }
        plain[out++] = text[index];
    }
    plain[out] = '\0';
    TrimString(plain);
}

// "[AOT] Wave won." gives tag "AOT" and rest "Wave won.". False when the line
// has no short "[Tag] " prefix.
bool SplitRenownChatTag(const char[] plain, char[] tag, int tagLength, char[] rest, int restLength)
{
    if (plain[0] != '[')
    {
        return false;
    }
    int close = FindCharInString(plain, ']');
    if (close < 2 || close >= RENOWN_CHAT_FILTER_TAG)
    {
        return false;
    }
    strcopy(tag, close < tagLength ? close : tagLength, plain[1]);
    int start = close + 1;
    while (plain[start] == ' ' || plain[start] == ':')
    {
        start++;
    }
    strcopy(rest, restLength, plain[start]);
    return true;
}

bool IsRenownChatQuietTag(const char[] tag)
{
    for (int index = 0; index < sizeof(g_RenownChatQuietTags); index++)
    {
        if (StrContains(tag, g_RenownChatQuietTags[index], false) == 0)
        {
            return true;
        }
    }
    // Debug tags name a function: "Timer_PlayerSpawn", "OnTerritoryLost".
    if (FindCharInString(tag, ' ') != -1)
    {
        return false;
    }
    if (FindCharInString(tag, '_') != -1)
    {
        return true;
    }
    for (int index = 0; tag[index] != '\0'; index++)
    {
        if (tag[index] >= 'a' && tag[index] <= 'z' && tag[index + 1] >= 'A' && tag[index + 1] <= 'Z')
        {
            return true;
        }
    }
    return false;
}

// Drops one trailing period (not an ellipsis), the house style.
void TrimRenownChatPeriod(char[] text)
{
    int length = strlen(text);
    if (length > 0 && text[length - 1] == '.' && !(length > 2 && text[length - 2] == '.'))
    {
        text[length - 1] = '\0';
    }
}

// The Renown line for a foreign one, colour tokens still as tokens. Returns
// -1 for an internal note, 1 for a rewrite, 0 when the words stay. Text from
// the other plugin (and the names in it) has its braces cleaned first, so it
// can never add a colour.
int RewriteRenownChatLine(const char[] tag, const char[] text, char[] line, int maxlen)
{
    char clean[RENOWN_CHAT_LENGTH];
    strcopy(clean, sizeof(clean), text);
    TrimRenownChatPeriod(clean);
    CleanRenownChatText(clean, sizeof(clean));
    for (int index = 0; index < sizeof(g_RenownChatRewrites); index++)
    {
        if (!StrEqual(tag, g_RenownChatRewrites[index][0], false))
        {
            continue;
        }
        Regex regex = g_RenownChatRewriteRegex[index];
        if (regex == null || regex.Match(clean) <= 0)
        {
            continue;
        }
        if (g_RenownChatRewrites[index][2][0] == '\0')
        {
            strcopy(line, maxlen, clean);
            return -1;
        }
        strcopy(line, maxlen, g_RenownChatRewrites[index][2]);
        char group[RENOWN_CHAT_LENGTH], token[4];
        for (int number = 1; number <= 3; number++)
        {
            FormatEx(token, sizeof(token), "$%d", number);
            if (StrContains(line, token) == -1)
            {
                continue;
            }
            if (!regex.GetSubString(number, group, sizeof(group)))
            {
                group[0] = '\0';
            }
            ReplaceString(line, maxlen, token, group);
        }
        return 1;
    }
    strcopy(line, maxlen, clean);
    return IsRenownChatQuietTag(tag) ? -1 : 0;
}

// --------------------------------------------------------------- the hooks

public Action OnRenownChatFilterSayText(UserMsg msgId, BfRead msg, const int[] players, int playersNum, bool reliable, bool init)
{
    if (!IsRenownChatFilterOn() || playersNum <= 0)
    {
        return Plugin_Continue;
    }
    msg.ReadByte();
    char text[RENOWN_CHAT_LENGTH];
    msg.ReadString(text, sizeof(text));
    return FilterRenownChatLine(text, players, playersNum);
}

public Action OnRenownChatFilterSayText2(UserMsg msgId, BfRead msg, const int[] players, int playersNum, bool reliable, bool init)
{
    if (!IsRenownChatFilterOn() || playersNum <= 0)
    {
        return Plugin_Continue;
    }
    msg.ReadByte();
    msg.ReadByte();
    char text[RENOWN_CHAT_LENGTH];
    msg.ReadString(text, sizeof(text));
    // A player's own chat names a TF_Chat_* format; the engine's lines are
    // localization keys. Neither is a plugin line.
    if (StrContains(text, "TF_Chat") == 0 || text[0] == '#')
    {
        return Plugin_Continue;
    }
    return FilterRenownChatLine(text, players, playersNum);
}

public Action OnRenownChatFilterTextMsg(UserMsg msgId, BfRead msg, const int[] players, int playersNum, bool reliable, bool init)
{
    if (!IsRenownChatFilterOn() || playersNum <= 0)
    {
        return Plugin_Continue;
    }
    if (msg.ReadByte() != RENOWN_CHAT_FILTER_PRINTTALK)
    {
        return Plugin_Continue;
    }
    char text[RENOWN_CHAT_LENGTH];
    msg.ReadString(text, sizeof(text));
    if (text[0] == '#')
    {
        return Plugin_Continue;
    }
    return FilterRenownChatLine(text, players, playersNum);
}

bool IsRenownChatFilterOn()
{
    return g_CvarRenownChatFilter != null && g_CvarRenownChatFilter.BoolValue;
}

// Renown's own line. A "[Tag]" at its start is part of a merc's name, not
// another plugin's tag.
bool IsRenownChatOwnLine(const char[] text)
{
    return strncmp(text, RENOWN_CHAT_PREFIX, strlen(RENOWN_CHAT_PREFIX)) == 0;
}

Action FilterRenownChatLine(const char[] text, const int[] players, int playersNum)
{
    char plain[RENOWN_CHAT_LENGTH], tag[RENOWN_CHAT_FILTER_TAG], rest[RENOWN_CHAT_LENGTH];
    StripRenownChatColors(text, plain, sizeof(plain));
    if (plain[0] == '\0')
    {
        return Plugin_Continue;
    }
    if (IsRenownChatOwnLine(text) || !SplitRenownChatTag(plain, tag, sizeof(tag), rest, sizeof(rest)))
    {
        if (IsRenownChatQuietLine(plain))
        {
            if (!IsRenownChatNoteRepeat(plain))
            {
                LogMessage("%s", plain);
            }
            return Plugin_Handled;
        }
        // Already Renown's voice, or a line with no tag: leave it, but drop
        // an exact repeat.
        return IsRenownChatRepeat(plain, players, playersNum) ? Plugin_Handled : Plugin_Continue;
    }
    char line[RENOWN_CHAT_LENGTH];
    int kind = RewriteRenownChatLine(tag, rest, line, sizeof(line));
    // A user message cannot be sent from inside a user message hook: the log
    // note or the Renown line goes out on the next frame.
    DataPack pack = new DataPack();
    pack.WriteCell(kind);
    pack.WriteString(tag);
    pack.WriteString(line);
    pack.WriteCell(playersNum);
    for (int index = 0; index < playersNum; index++)
    {
        int client = players[index];
        pack.WriteCell(client >= 1 && client <= MaxClients && IsClientInGame(client) ? GetClientUserId(client) : 0);
    }
    RequestFrame(Frame_RenownChatFilterSend, pack);
    return Plugin_Handled;
}

// True when this internal note was already logged in the last few seconds.
// A line printed to everyone arrives once per player, and Defender TFBots
// rebuilds the lineup many times at map start: one log line, not dozens (#286).
bool IsRenownChatNoteRepeat(const char[] note)
{
    float now = GetEngineTime();
    if (IsRenownChatLineupNote(note))
    {
        return IsRenownChatLineupRepeat(now);
    }
    if (g_RenownChatLastNoteAt > 0.0 && now - g_RenownChatLastNoteAt < RENOWN_CHAT_FILTER_REPEAT && StrEqual(g_RenownChatLastNote, note))
    {
        return true;
    }
    strcopy(g_RenownChatLastNote, sizeof(g_RenownChatLastNote), note);
    g_RenownChatLastNoteAt = now;
    return false;
}

// True when every player already got this exact line in the last few
// seconds. Marks it as sent for the others.
bool IsRenownChatRepeat(const char[] plain, const int[] players, int playersNum)
{
    float now = GetEngineTime();
    bool fresh = false;
    for (int index = 0; index < playersNum; index++)
    {
        int client = players[index];
        if (client < 1 || client > MaxClients)
        {
            continue;
        }
        if (now - g_RenownChatLastAt[client] < RENOWN_CHAT_FILTER_REPEAT && StrEqual(g_RenownChatLastLine[client], plain))
        {
            continue;
        }
        fresh = true;
        strcopy(g_RenownChatLastLine[client], sizeof(g_RenownChatLastLine[]), plain);
        g_RenownChatLastAt[client] = now;
    }
    return !fresh;
}

public void Frame_RenownChatFilterSend(any data)
{
    DataPack pack = view_as<DataPack>(data);
    pack.Reset();
    int kind = pack.ReadCell();
    char tag[RENOWN_CHAT_FILTER_TAG], line[RENOWN_CHAT_LENGTH], prepared[RENOWN_CHAT_LENGTH];
    pack.ReadString(tag, sizeof(tag));
    pack.ReadString(line, sizeof(line));
    if (kind < 0)
    {
        delete pack;
        char note[RENOWN_CHAT_LENGTH];
        FormatEx(note, sizeof(note), "[%s] %s", tag, line);
        if (!IsRenownChatNoteRepeat(note))
        {
            RenownChatLog(ADMFLAG_GENERIC, "%s", note);
        }
        return;
    }
    bool lineupHint = StrEqual(line, RENOWN_CHAT_LINEUP_HINT);
    RenownChatPrepareFormat(line, prepared, sizeof(prepared), true);
    int count = pack.ReadCell();
    for (int index = 0; index < count; index++)
    {
        int client = GetClientOfUserId(pack.ReadCell());
        if (IsRenownChatTarget(client) && (!lineupHint || ShouldShowRenownChatLineupHint(client, IsRenownSquadFillOn())))
        {
            // The line is an argument, never the format: a '%' from the
            // other plugin stays text. The resend passes this filter again,
            // which drops it as a repeat if the player just saw it.
            PrintToChat(client, "%s%s", RENOWN_CHAT_PREFIX, prepared);
        }
    }
    delete pack;
}

#include "renown/chat_filter_tests.inc"
