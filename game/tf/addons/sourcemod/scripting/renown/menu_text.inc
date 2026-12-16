#if defined _RENOWN_MENU_TEXT_INCLUDED
    #endinput
#endif
#define _RENOWN_MENU_TEXT_INCLUDED

// Menu: the text rules every screen shares. A comma for thousands, names cut
// to fit a row, and no "Steam 123456" where a name belongs.
// Included from menu.inc. Tests in menu_groups_tests.inc.

// A row's name: this many characters, and never more bytes than this, so a
// page of names in wide scripts still fits TF2's menu.
#define RENOWN_MENU_NAME_CHARS 18
#define RENOWN_MENU_NAME_BYTES 36
// The line under a menu item.
#define RENOWN_MENU_STATUS_CHARS 34
// TF2 cuts a menu short after about 500 bytes.
#define RENOWN_MENU_MAX_BYTES 450

// 1240 as "1,240".
void FormatRenownThousands(int value, char[] buffer, int maxlen)
{
    int size = value < 0 ? -value : value;
    char sign[2];
    strcopy(sign, sizeof(sign), value < 0 ? "-" : "");
    if (size < 1000)
    {
        FormatEx(buffer, maxlen, "%s%d", sign, size);
    }
    else if (size < 1000000)
    {
        FormatEx(buffer, maxlen, "%s%d,%03d", sign, size / 1000, size % 1000);
    }
    else if (size < 1000000000)
    {
        FormatEx(buffer, maxlen, "%s%d,%03d,%03d", sign, size / 1000000, (size / 1000) % 1000, size % 1000);
    }
    else
    {
        FormatEx(buffer, maxlen, "%s%d,%03d,%03d,%03d", sign, size / 1000000000, (size / 1000000) % 1000, (size / 1000) % 1000, size % 1000);
    }
}

// How many bytes the UTF-8 character starting with this byte takes. A stray
// byte counts as one.
int GetRenownUtf8Bytes(int first)
{
    first &= 0xFF;
    if (first >= 0xF0) return 4;
    if (first >= 0xE0) return 3;
    if (first >= 0xC0) return 2;
    return 1;
}

stock int CountRenownCharacters(const char[] text)
{
    int count = 0;
    for (int index = 0; text[index] != '\0'; index++)
    {
        if ((text[index] & 0xC0) != 0x80)
        {
            count++;
        }
    }
    return count;
}

// A name for one row: whole characters only, on one line.
void CutRenownMenuName(const char[] name, char[] buffer, int maxlen, int maxChars = RENOWN_MENU_NAME_CHARS, int maxBytes = RENOWN_MENU_NAME_BYTES)
{
    int length = strlen(name);
    int limit = maxBytes < maxlen - 1 ? maxBytes : maxlen - 1;
    int used = 0;
    for (int chars = 0; chars < maxChars && used < length; chars++)
    {
        int bytes = GetRenownUtf8Bytes(name[used]);
        if (used + bytes > limit || used + bytes > length)
        {
            break;
        }
        used += bytes;
    }
    for (int index = 0; index < used; index++)
    {
        bool space = name[index] == '\n' || name[index] == '\r' || name[index] == '\t';
        buffer[index] = name[index];
        if (space)
        {
            buffer[index] = ' ';
        }
    }
    buffer[used] = '\0';
    TrimString(buffer);
}

// The site writes "Steam 123456" for a merc whose name Steam never gave.
// That is an id, not a name.
stock bool IsRenownSteamStandIn(const char[] name)
{
    if (strncmp(name, "Steam ", 6, false) != 0 || name[6] == '\0')
    {
        return false;
    }
    for (int index = 6; name[index] != '\0'; index++)
    {
        if (!IsCharNumeric(name[index]))
        {
            return false;
        }
    }
    return true;
}

// A merc's name from an API answer: their name in this server when the API
// has none, else "Merc". steamId may be empty. A stock: a build without REST
// in Pawn reads no answers.
stock void FixRenownApiName(char[] name, int maxlen, const char[] steamId)
{
    if (name[0] != '\0' && !IsRenownSteamStandIn(name))
    {
        return;
    }
    int client = 0;
#if defined _ripext_included_
    if (steamId[0] != '\0')
    {
        client = FindRenownTimerClientBySteamId(steamId);
    }
#else
    #pragma unused steamId
#endif
    if (client < 1 || !GetClientName(client, name, maxlen) || name[0] == '\0')
    {
        strcopy(name, maxlen, "Merc");
    }
}

// How far a level is: XP earned in it, XP it takes. False at the top level
// of a Casual tier, which has no next one. Career and season XP share the
// curve (progression.inc).
bool GetRenownLevelProgress(int xp, int level, int &earned, int &needed)
{
    earned = 0;
    needed = 0;
    if (level < 1 || level >= 150)
    {
        return false;
    }
    int tierXp = xp > 0 ? xp % GetCasualXpRequiredForLevel(150) : 0;
    earned = tierXp - GetCasualXpRequiredForLevel(level);
    needed = GetCasualXpRequiredForLevel(level + 1) - GetCasualXpRequiredForLevel(level);
    if (earned < 0) earned = 0;
    if (earned > needed) earned = needed;
    return needed > 0;
}

// "2,910 of 3,750 XP to level 7 (77%)", or that there is no next level.
void FormatRenownLevelProgress(int xp, int level, int topLevel, char[] buffer, int maxlen)
{
    int earned, needed;
    if (level >= topLevel || !GetRenownLevelProgress(xp, level, earned, needed))
    {
        strcopy(buffer, maxlen, "Every level reached");
        return;
    }
    char have[16], want[16];
    FormatRenownThousands(earned, have, sizeof(have));
    FormatRenownThousands(needed, want, sizeof(want));
    FormatEx(buffer, maxlen, "%s of %s XP to level %d (%d%%)", have, want, level + 1, earned * 100 / needed);
}

// What a group menu's item looks like: the label, one line under it, a blank
// line. The blank line goes first when a screen gets too long.
void AddRenownGroupItem(Menu menu, RenownScreen screen, const char[] label, const char[] format, any ...)
{
    char status[64], item[128], id[24];
    VFormat(status, sizeof(status), format, 5);
    FormatEx(item, sizeof(item), "%s\n  %s\n \n", label, status);
    GetRenownScreenId(screen, id, sizeof(id));
    menu.AddItem(id, item);
}

// Back of a group's screen, or of the group itself.
public int RenownGroupMenuHandler(Menu menu, MenuAction action, int client, int item)
{
    if (action == MenuAction_End)
    {
        delete menu;
        return 0;
    }
    if (!IsRenownPlayer(client))
    {
        return 0;
    }
    if (action == MenuAction_Cancel)
    {
        if (item == MenuCancel_ExitBack)
        {
            ShowRenownMainMenu(client);
        }
        return 0;
    }
    char info[24];
    if (action == MenuAction_Select && menu.GetItem(item, info, sizeof(info)))
    {
        ShowRenownScreen(client, FindRenownScreen(info));
    }
    return 0;
}
