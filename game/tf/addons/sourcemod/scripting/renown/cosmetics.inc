#if defined _RENOWN_COSMETICS_INCLUDED
    #endinput
#endif
#define _RENOWN_COSMETICS_INCLUDED

// Equipped cosmetics in game chat: a merc's title and name paint from the
// Renown Locker, read from the API. Chat only; nothing here touches combat.
// The same answer carries the merc's weapon looks (killstreak sheen and
// Australium weapons), which weapon_looks.inc puts on their weapons.
//
//   GET {renown_api_url}/api/renown/cosmetics                     the catalog, once per map
//   GET {renown_api_url}/api/renown/cosmetics/player/<steamId64>  one merc's equipped look
//
// Both are public reads, sent without the sync token. The catalog keeps only
// what chat needs: each paint's colours and each title's name and quality. A
// look is read when the merc's Steam ID is known, again on every sync tick
// (Timer_RenownSync, 2 minutes) and when they spawn or resupply (at most
// every 15 seconds, weapon_looks.inc), and dropped when they leave.
//
// Chat is rewritten in the engine's own SayText2 message, after every say
// hook has run. The engine has already picked who hears it (team chat, dead
// chat, spectators), and a gagged player (basecomm, SourceComms) never gets
// that far. Plugins that read OnClientSayCommand_Post see the line as
// usual. A merc with an honour today (honors.inc) wears that title instead of
// their own. A merc with no title and no paint, or one whose look the
// API never answered, keeps TF2's own line.
//
// Design: apps/fumadocs/content/docs/cosmetics.mdx, "In the server".

#define RENOWN_COSMETIC_ID_LENGTH 64
#define RENOWN_COSMETIC_TITLE_LENGTH 48
// A user message holds at most 255 bytes, and SayText2 spends 3 on the
// author, the chat flag and the end of the string.
#define RENOWN_COSMETIC_CHAT_LENGTH 240
// TF2's own separator between name and message, so these lines line up with
// everyone else's.
#define RENOWN_COSMETIC_CHAT_SEPARATOR " :  "
// Room for a title, a name, their colours and the separator.
#define RENOWN_CHAT_SPEAKER_LENGTH (RENOWN_COSMETIC_TITLE_LENGTH + MAX_NAME_LENGTH + 32)

ConVar g_CvarRenownCosmeticsChat;
UserMsg g_RenownSayText2 = INVALID_MESSAGE_ID;
// Paint id -> "RRGGBB" or "team". Title id -> "RRGGBB" quality colour then the name.
StringMap g_RenownCosmeticPaints;
// Paint id -> "RRGGBB", the second half of the name, for a two-colour paint only.
StringMap g_RenownCosmeticPaints2;
StringMap g_RenownCosmeticTitles;
bool g_RenownCosmeticsCatalogPending;
char g_RenownCosmeticPaintId[MAXPLAYERS + 1][RENOWN_COSMETIC_ID_LENGTH];
char g_RenownCosmeticTitleId[MAXPLAYERS + 1][RENOWN_COSMETIC_ID_LENGTH];
// The merc's own words, while they wear their custom title (#282). The API
// filters them; empty for every other title.
char g_RenownCosmeticTitleText[MAXPLAYERS + 1][RENOWN_COSMETIC_TITLE_LENGTH];

void InitRenownCosmetics()
{
    g_CvarRenownCosmeticsChat = CreateConVar("renown_cosmetics_chat", "1", "Show equipped Renown titles and name paint in chat (1/0)", _, true, 0.0, true, 1.0);
    g_RenownCosmeticPaints = new StringMap();
    g_RenownCosmeticPaints2 = new StringMap();
    g_RenownCosmeticTitles = new StringMap();
    g_RenownSayText2 = GetUserMessageId("SayText2");
    if (g_RenownSayText2 != INVALID_MESSAGE_ID && GetUserMessageType() == UM_BitBuf)
    {
        HookUserMessage(g_RenownSayText2, OnRenownCosmeticSayText2, true);
    }
    InitRenownWeaponLooks();
    InitRenownTitleText();
    InitRenownHonors();
}

void ResetRenownCosmeticsClient(int client)
{
    if (client < 1 || client > MaxClients)
    {
        return;
    }
    g_RenownCosmeticPaintId[client][0] = '\0';
    g_RenownCosmeticTitleId[client][0] = '\0';
    g_RenownCosmeticTitleText[client][0] = '\0';
    ResetRenownWeaponLooks(client);
}

// ---------------------------------------------------------------- pure rules

// "#cf6a32" or "cf6a32" -> "CF6A32"; "team" stays "team". Anything else is no paint.
bool ParseRenownCosmeticPaint(const char[] color, char[] paint, int maxlen)
{
    paint[0] = '\0';
    if (StrEqual(color, "team", false))
    {
        strcopy(paint, maxlen, "team");
        return true;
    }
    int start = color[0] == '#' ? 1 : 0;
    if (strlen(color) != start + 6 || maxlen < 7)
    {
        return false;
    }
    char hex[7];
    for (int index = 0; index < 6; index++)
    {
        int ch = color[start + index];
        if (ch >= 'a' && ch <= 'f')
        {
            ch -= 'a' - 'A';
        }
        if (!((ch >= '0' && ch <= '9') || (ch >= 'A' && ch <= 'F')))
        {
            return false;
        }
        hex[index] = ch;
    }
    hex[6] = '\0';
    strcopy(paint, maxlen, hex);
    return true;
}

// The colour a name is drawn in: the paint, or for Team Spirit the speaker's
// team (RED B8383B, BLU 5885A2). False when there is none, such as Team
// Spirit on a spectator.
bool ResolveRenownCosmeticPaint(const char[] paint, int team, char[] hex, int maxlen)
{
    hex[0] = '\0';
    if (paint[0] == '\0')
    {
        return false;
    }
    if (StrEqual(paint, "team"))
    {
        if (team == view_as<int>(TFTeam_Red))
        {
            strcopy(hex, maxlen, "B8383B");
            return true;
        }
        if (team == view_as<int>(TFTeam_Blue))
        {
            strcopy(hex, maxlen, "5885A2");
            return true;
        }
        return false;
    }
    strcopy(hex, maxlen, paint);
    return true;
}

// TF2's item quality colours (QUALITY_COLORS on the site). Unknown is Unique.
void GetRenownCosmeticQualityColor(const char[] quality, char[] hex, int maxlen)
{
    if (StrEqual(quality, "vintage", false))
    {
        strcopy(hex, maxlen, "476291");
    }
    else if (StrEqual(quality, "genuine", false))
    {
        strcopy(hex, maxlen, "4D7455");
    }
    else if (StrEqual(quality, "strange", false))
    {
        strcopy(hex, maxlen, "CF6A32");
    }
    else if (StrEqual(quality, "haunted", false))
    {
        strcopy(hex, maxlen, "38F3AB");
    }
    else if (StrEqual(quality, "collectors", false))
    {
        strcopy(hex, maxlen, "AA0000");
    }
    else if (StrEqual(quality, "unusual", false))
    {
        strcopy(hex, maxlen, "8650AC");
    }
    else
    {
        strcopy(hex, maxlen, "FFD700");
    }
}

// The words TF2 puts before a chat line, by the engine's chat format name.
// False for a format this plugin does not rewrite; that line is left alone.
bool GetRenownCosmeticChatPrefix(const char[] format, char[] prefix, int maxlen)
{
    int start = format[0] == '#' ? 1 : 0;
    if (StrEqual(format[start], "TF_Chat_All"))
    {
        strcopy(prefix, maxlen, "");
    }
    else if (StrEqual(format[start], "TF_Chat_Team"))
    {
        strcopy(prefix, maxlen, "(TEAM) ");
    }
    else if (StrEqual(format[start], "TF_Chat_AllDead"))
    {
        strcopy(prefix, maxlen, "*DEAD* ");
    }
    else if (StrEqual(format[start], "TF_Chat_Team_Dead"))
    {
        strcopy(prefix, maxlen, "*DEAD*(TEAM) ");
    }
    else if (StrEqual(format[start], "TF_Chat_AllSpec"))
    {
        strcopy(prefix, maxlen, "*SPEC* ");
    }
    else if (StrEqual(format[start], "TF_Chat_Spec"))
    {
        strcopy(prefix, maxlen, "(Spectator) ");
    }
    else
    {
        prefix[0] = '\0';
        return false;
    }
    return true;
}

// Control bytes are TF2's colour codes: none may come from a name, a title or
// a message.
void StripRenownCosmeticControls(char[] text)
{
    int write = 0;
    for (int read = 0; text[read] != '\0'; read++)
    {
        if (text[read] >= 1 && text[read] < 32)
        {
            continue;
        }
        text[write++] = text[read];
    }
    text[write] = '\0';
}

// The byte where the second half of a name starts: its characters in two, the
// odd one on the left. A UTF-8 character is never cut. The end of the name when
// it has no second half. The site cuts it the same way (name-in-paint.tsx).
int RenownNameHalf(const char[] name)
{
    int length = strlen(name);
    int characters = 0;
    for (int index = 0; index < length; index++)
    {
        // Every byte but the later ones of a character (10xxxxxx) starts one.
        if ((name[index] & 0xC0) != 0x80)
        {
            characters++;
        }
    }
    int left = (characters + 1) / 2;
    for (int index = 0; index < length; index++)
    {
        if ((name[index] & 0xC0) == 0x80)
        {
            continue;
        }
        if (left == 0)
        {
            return index;
        }
        left--;
    }
    return length;
}

// Who speaks, as every chat line starts: "[Title] Name :  ", the title in its
// quality colour and the name in nameHex, or without one in the author's team
// colour. A two-colour paint draws the name's second half in nameHex2.
// Local chat and lines from other servers (global_chat_rules.inc) both draw a
// merc with this, so the two always look the same.
void FormatRenownChatSpeaker(const char[] title, const char[] titleHex, const char[] nameHex, const char[] name, char[] speaker, int maxlen, const char[] nameHex2 = "")
{
    char cleanTitle[RENOWN_COSMETIC_TITLE_LENGTH], cleanName[MAX_NAME_LENGTH];
    strcopy(cleanTitle, sizeof(cleanTitle), title);
    strcopy(cleanName, sizeof(cleanName), name);
    StripRenownCosmeticControls(cleanTitle);
    StripRenownCosmeticControls(cleanName);

    char tag[RENOWN_COSMETIC_TITLE_LENGTH + 16];
    if (cleanTitle[0] != '\0')
    {
        FormatEx(tag, sizeof(tag), "\x07%s[%s]\x01 ", titleHex[0] != '\0' ? titleHex : "FFD700", cleanTitle);
    }
    char nameColor[8];
    if (nameHex[0] != '\0')
    {
        FormatEx(nameColor, sizeof(nameColor), "\x07%s", nameHex);
    }
    else
    {
        // \x03 is the author's team colour, as TF2 draws a name.
        strcopy(nameColor, sizeof(nameColor), "\x03");
    }
    int half = RenownNameHalf(cleanName);
    if (nameHex[0] != '\0' && nameHex2[0] != '\0' && cleanName[half] != '\0')
    {
        char first[MAX_NAME_LENGTH];
        strcopy(first, half + 1, cleanName);
        FormatEx(speaker, maxlen, "%s%s%s\x07%s%s\x01%s", tag, nameColor, first, nameHex2, cleanName[half], RENOWN_COSMETIC_CHAT_SEPARATOR);
        return;
    }
    FormatEx(speaker, maxlen, "%s%s%s\x01%s", tag, nameColor, cleanName, RENOWN_COSMETIC_CHAT_SEPARATOR);
}

// One chat line: "[Title] Name :  message", the tag in its quality colour and
// the name in its paint (or the team colour without one). False when there is
// no title and no paint, the format is not one to rewrite, or the line would
// not fit; the caller then leaves TF2's own line alone. A line that fits only
// without the 7 bytes of a second name colour is drawn without it.
bool FormatRenownCosmeticChat(const char[] format, const char[] title, const char[] titleHex, const char[] nameHex, const char[] name, const char[] message, char[] line, int maxlen, const char[] nameHex2 = "")
{
    line[0] = '\0';
    char prefix[24];
    if ((title[0] == '\0' && nameHex[0] == '\0') || !GetRenownCosmeticChatPrefix(format, prefix, sizeof(prefix)))
    {
        return false;
    }
    char cleanTitle[RENOWN_COSMETIC_TITLE_LENGTH], cleanMessage[RENOWN_COSMETIC_CHAT_LENGTH];
    strcopy(cleanTitle, sizeof(cleanTitle), title);
    strcopy(cleanMessage, sizeof(cleanMessage), message);
    StripRenownCosmeticControls(cleanTitle);
    StripRenownCosmeticControls(cleanMessage);
    if (cleanTitle[0] == '\0' && nameHex[0] == '\0')
    {
        return false;
    }
    char speaker[RENOWN_CHAT_SPEAKER_LENGTH];
    FormatRenownChatSpeaker(cleanTitle, titleHex, nameHex, name, speaker, sizeof(speaker), nameHex2);
    // One byte more than a SayText2 can carry, so an overlong line is seen.
    char text[RENOWN_COSMETIC_CHAT_LENGTH + 2];
    int length = FormatEx(text, sizeof(text), "\x01%s%s%s", prefix, speaker, cleanMessage);
    if (nameHex2[0] != '\0' && (length > RENOWN_COSMETIC_CHAT_LENGTH || length >= maxlen))
    {
        FormatRenownChatSpeaker(cleanTitle, titleHex, nameHex, name, speaker, sizeof(speaker));
        length = FormatEx(text, sizeof(text), "\x01%s%s%s", prefix, speaker, cleanMessage);
    }
    if (length > RENOWN_COSMETIC_CHAT_LENGTH || length >= maxlen)
    {
        return false;
    }
    strcopy(line, maxlen, text);
    return true;
}

#include "renown/honors.inc"

#include "renown/cosmetics_chat.inc"

// The worn title over the merc's head (#282).
#include "renown/title_text.inc"

#include "renown/weapon_looks.inc"

#include "renown/cosmetics_api.inc"

#include "renown/cosmetics_tests.inc"

#include "renown/title_text_tests.inc"

#include "renown/honors_tests.inc"
