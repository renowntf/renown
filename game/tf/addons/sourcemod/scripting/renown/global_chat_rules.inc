#if defined _RENOWN_GLOBAL_CHAT_RULES_INCLUDED
    #endinput
#endif
#define _RENOWN_GLOBAL_CHAT_RULES_INCLUDED

// Global chat: the rules with no game or network state, so the unit tests
// cover each one (global_chat_tests.inc). Included from global_chat.inc.
// Stocks: a build without REST in Pawn uses only the text cleaner.

// A line as it is read from chat or from the API. The API keeps a line to
// 300 characters (game-data chat.ts CHAT_TEXT_MAX), up to 4 bytes each.
#define RENOWN_GLOBAL_CHAT_TEXT 1024
// A writer's name on a printed line, in bytes.
#define RENOWN_GLOBAL_CHAT_NAME_BYTES 64
// A server's name in the tag, in bytes. With the longest title and name this
// still leaves RENOWN_GLOBAL_CHAT_PIECE_MIN bytes for the text.
#define RENOWN_GLOBAL_CHAT_SOURCE_BYTES 40
// The server tag's grey, the same as on titan.tf's servers.
#define RENOWN_GLOBAL_CHAT_TAG_COLOUR "\x07C8CBC2"
// Room for the tag and the longest speaker.
#define RENOWN_GLOBAL_CHAT_HEADER_LENGTH (RENOWN_CHAT_SPEAKER_LENGTH + RENOWN_GLOBAL_CHAT_SOURCE_BYTES + 16)
// One printed chat message holds about 250 bytes with its color bytes.
#define RENOWN_GLOBAL_CHAT_MESSAGE_BYTES 240
// The least text a printed piece carries, however long its header is.
#define RENOWN_GLOBAL_CHAT_PIECE_MIN 48
// A line id of the API: 17 digits (routes/chat.ts chatLineIdSchema).
#define RENOWN_GLOBAL_CHAT_ID_LENGTH 17
// Seconds between two lines of one merc from this server. The API has the
// real rate limit; this only keeps a held key from sending requests.
#define RENOWN_GLOBAL_CHAT_GAP 1.0
// The waits after a failed poll: 5 s, doubling, up to a minute.
#define RENOWN_GLOBAL_CHAT_RETRY_MIN 5.0
#define RENOWN_GLOBAL_CHAT_RETRY_MAX 60.0
// Seconds after the last poll was sent in which the next one still asks for
// the lines since. Longer than a map change, and than a poll that times out
// plus the longest wait after it.
#define RENOWN_GLOBAL_CHAT_KEEP 120.0

// A line id as the API gives it: exactly 17 digits. Anything else is not
// put into a request.
stock bool IsRenownGlobalChatId(const char[] id)
{
    if (strlen(id) != RENOWN_GLOBAL_CHAT_ID_LENGTH)
    {
        return false;
    }
    for (int index = 0; index < RENOWN_GLOBAL_CHAT_ID_LENGTH; index++)
    {
        if (id[index] < '0' || id[index] > '9')
        {
            return false;
        }
    }
    return true;
}

// Text a merc typed or the API sent, made safe to print: control bytes
// (TF2's color codes among them) become spaces, quotes a console command
// wraps its argument in are dropped, and the ends are trimmed. False when
// nothing is left.
bool CleanRenownGlobalChatText(char[] text)
{
    StripQuotes(text);
    for (int index = 0; text[index] != '\0'; index++)
    {
        if (text[index] > 0 && text[index] < ' ')
        {
            text[index] = ' ';
        }
    }
    // A line cut in the middle of a character cannot be sent.
    CleanRenownRobotName(text);
    return text[0] != '\0';
}

// Where the piece of text that starts at start ends (the index after its
// last byte), for a piece of at most maxBytes: the end of the text when it
// fits, else the last space in the piece's second half, else the last whole
// character. Never inside a UTF-8 character.
stock int RenownGlobalChatPieceEnd(const char[] text, int start, int maxBytes)
{
    int length = strlen(text);
    if (maxBytes < 4)
    {
        // One whole character always fits.
        maxBytes = 4;
    }
    if (start >= length || length - start <= maxBytes)
    {
        return length;
    }
    int end = start + maxBytes;
    // A continuation byte (10xxxxxx) is the middle of a character.
    while (end > start + 1 && (text[end] & 0xC0) == 0x80)
    {
        end--;
    }
    for (int index = end; index > start + maxBytes / 2; index--)
    {
        if (text[index] == ' ')
        {
            return index;
        }
    }
    return end;
}

// Copies at most maxBytes of a name, whole characters only.
stock void CopyRenownGlobalChatName(const char[] name, char[] buffer, int maxlen, int maxBytes)
{
    int end = RenownGlobalChatPieceEnd(name, 0, maxBytes);
    int size = end + 1 < maxlen ? end + 1 : maxlen;
    strcopy(buffer, size, name);
    TrimString(buffer);
}

// "RRGGBB" as the API sent it, or empty when it is anything else.
stock void CopyRenownGlobalChatHex(const char[] color, char[] hex, int maxlen)
{
    if (!ParseRenownCosmeticPaint(color, hex, maxlen) || StrEqual(hex, "team"))
    {
        hex[0] = '\0';
    }
}

// The colour TF2 draws a name in, by team. The reader's game knows only the
// teams of its own players, so a line for other servers names the colour.
stock void GetRenownChatTeamHex(int team, char[] hex, int maxlen)
{
    if (team == view_as<int>(TFTeam_Red))
    {
        strcopy(hex, maxlen, "FF4040");
    }
    else if (team == view_as<int>(TFTeam_Blue))
    {
        strcopy(hex, maxlen, "99CCFF");
    }
    else
    {
        strcopy(hex, maxlen, "CCCCCC");
    }
}

// The start of a line of the global chat: a grey "(server) " tag, then the
// merc exactly as local chat draws them (FormatRenownChatSpeaker). A writer
// with no look (the site, an older server) has TF2's no-team colour. Empty for
// a system line, which has no writer. A second name colour is left out when its
// 7 bytes would take the room of the text.
stock void FormatRenownGlobalChatHeader(const char[] source, const char[] title, const char[] titleHex, const char[] nameHex, const char[] name, char[] header, int maxlen, const char[] nameHex2 = "")
{
    header[0] = '\0';
    if (name[0] == '\0')
    {
        return;
    }
    char hex[8], hex2[8], speaker[RENOWN_CHAT_SPEAKER_LENGTH];
    strcopy(hex, sizeof(hex), nameHex);
    strcopy(hex2, sizeof(hex2), nameHex2);
    if (hex[0] == '\0')
    {
        hex2[0] = '\0';
        GetRenownChatTeamHex(0, hex, sizeof(hex));
    }
    FormatRenownChatSpeaker(title, titleHex, hex, name, speaker, sizeof(speaker), hex2);
    if (source[0] == '\0')
    {
        strcopy(header, maxlen, speaker);
        return;
    }
    int length = FormatEx(header, maxlen, "%s(%s)\x01 %s", RENOWN_GLOBAL_CHAT_TAG_COLOUR, source, speaker);
    if (hex2[0] != '\0' && 1 + length + RENOWN_GLOBAL_CHAT_PIECE_MIN > RENOWN_GLOBAL_CHAT_MESSAGE_BYTES)
    {
        FormatRenownChatSpeaker(title, titleHex, hex, name, speaker, sizeof(speaker));
        FormatEx(header, maxlen, "%s(%s)\x01 %s", RENOWN_GLOBAL_CHAT_TAG_COLOUR, source, speaker);
    }
}

// How long to wait before asking again after this many failed polls in a
// row (1 for the first).
stock float RenownGlobalChatRetryDelay(int failures)
{
    float delay = RENOWN_GLOBAL_CHAT_RETRY_MIN;
    for (int index = 1; index < failures && delay < RENOWN_GLOBAL_CHAT_RETRY_MAX; index++)
    {
        delay *= 2.0;
    }
    return delay > RENOWN_GLOBAL_CHAT_RETRY_MAX ? RENOWN_GLOBAL_CHAT_RETRY_MAX : delay;
}

// The server asks the API for lines only when somebody can read them: the
// feature is on, a human is connected and no request is out already.
stock bool ShouldRenownGlobalChatPoll(bool enabled, int humans, bool pending)
{
    return enabled && humans > 0 && !pending;
}

// Whether the last line read is recent enough to ask for what came after it.
// Later the server was empty, and old lines are not replayed into a game.
stock bool IsRenownGlobalChatLastFresh(float now, float askedAt)
{
    return now - askedAt <= RENOWN_GLOBAL_CHAT_KEEP;
}

// A merc may send a line when their last one is answered and the short gap
// since it has passed.
stock bool CanRenownGlobalChatSend(bool busy, float now, float nextAllowed)
{
    return !busy && now >= nextAllowed;
}
