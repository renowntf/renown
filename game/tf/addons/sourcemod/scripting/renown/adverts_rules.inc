#if defined _RENOWN_ADVERTS_RULES_INCLUDED
    #endinput
#endif
#define _RENOWN_ADVERTS_RULES_INCLUDED

// Chat adverts: the pure rules (rotation, timing, links, text checks).
// Unit tested in adverts_tests.inc. Included from adverts.inc.

// The line after `last` in the rotation, skipping the Alchemy line when it
// is not allowed; -1 when no line can be posted.
int NextRenownAdvertIndex(const bool[] isAlchemy, int count, int last, bool allowAlchemy)
{
    if (count <= 0)
    {
        return -1;
    }
    if (last < -1 || last >= count)
    {
        last = -1;
    }
    for (int step = 1; step <= count; step++)
    {
        int index = (last + step) % count;
        if (allowAlchemy || !isAlchemy[index])
        {
            return index;
        }
    }
    return -1;
}

// Whether a rotation line may go out now.
bool IsRenownAdvertDue(bool enabled, int humans, bool waveRunning, float elapsed, float interval)
{
    return enabled && humans > 0 && !waveRunning && elapsed >= interval;
}

// "https://renown.tf/" -> "renown.tf": chat has no clicks, so the link is
// shown the short way players type it. A query string or fragment never
// reaches chat: tracking tags stay server-side, behind a short redirect.
void FormatRenownAdvertLink(const char[] url, char[] buffer, int maxlen)
{
    int start = 0;
    if (strncmp(url, "https://", 8, false) == 0)
    {
        start = 8;
    }
    else if (strncmp(url, "http://", 7, false) == 0)
    {
        start = 7;
    }
    strcopy(buffer, maxlen, url[start]);
    int cut = FindCharInString(buffer, '?');
    if (cut != -1)
    {
        buffer[cut] = '\0';
    }
    cut = FindCharInString(buffer, '#');
    if (cut != -1)
    {
        buffer[cut] = '\0';
    }
    int length = strlen(buffer);
    while (length > 0 && buffer[length - 1] == '/')
    {
        buffer[--length] = '\0';
    }
}

// Text from the API reaches chat as plain text: control bytes (TF2's color
// codes among them) become spaces.
void CleanRenownAdvertText(char[] text)
{
    for (int index = 0; text[index] != '\0'; index++)
    {
        if (text[index] > 0 && text[index] < ' ')
        {
            text[index] = ' ';
        }
    }
    TrimString(text);
}

// An http(s) link with no spaces or control bytes.
bool IsRenownAdvertUrl(const char[] url)
{
    if (strncmp(url, "https://", 8, false) != 0 && strncmp(url, "http://", 7, false) != 0)
    {
        return false;
    }
    for (int index = 0; url[index] != '\0'; index++)
    {
        if (url[index] > 0 && url[index] <= ' ')
        {
            return false;
        }
    }
    return true;
}

// Fills the placeholders and doubles every '%', so the result is safe as the
// format string of RenownChatAll. {alchemy} is the portal's short link
// renown.tf/host, which redirects to Alchemy with the live campaign's UTM
// tags (apps/web src/app/host/route.ts).
void FormatRenownAdvertLine(const char[] raw, const char[] portal, char[] buffer, int maxlen)
{
    strcopy(buffer, maxlen, raw);
    ReplaceString(buffer, maxlen, "%", "%%");
    char link[256];
    FormatRenownAdvertLink(portal, link, sizeof(link));
    ReplaceString(link, sizeof(link), "%", "%%");
    ReplaceString(buffer, maxlen, "{portal}", link);
    StrCat(link, sizeof(link), RENOWN_ADVERTS_HOST_PATH);
    ReplaceString(buffer, maxlen, "{alchemy}", link);
}

// The calendar's chat line: headline, then the link.
void BuildRenownAdvertPromoLine(const char[] headline, char[] buffer, int maxlen)
{
    FormatEx(buffer, maxlen, "%s: {cmd}{alchemy}{reset}", headline);
}
