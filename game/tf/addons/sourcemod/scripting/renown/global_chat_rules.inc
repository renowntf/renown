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
// A writer's or a server's name on a printed line, in bytes.
#define RENOWN_GLOBAL_CHAT_NAME_BYTES 64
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
    TrimString(text);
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

// A merc may send a line when their last one is answered and the short gap
// since it has passed.
stock bool CanRenownGlobalChatSend(bool busy, float now, float nextAllowed)
{
    return !busy && now >= nextAllowed;
}
