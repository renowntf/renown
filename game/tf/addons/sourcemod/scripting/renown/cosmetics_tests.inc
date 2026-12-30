#if defined _RENOWN_COSMETICS_TESTS_INCLUDED
    #endinput
#endif
#define _RENOWN_COSMETICS_TESTS_INCLUDED

// Cosmetics: unit tests (RENOWN_TESTS builds only).
// Included from cosmetics.inc.

// ---- Unit tests (test build only, run from tests.inc) -------------------------

#if defined RENOWN_TESTS
#include <testing>

void ExpectRenownPaint(const char[] color, bool parsed, const char[] expected)
{
    char paint[8];
    char text[64];
    FormatEx(text, sizeof(text), "paint \"%s\" parses", color);
    AssertTrue(text, ParseRenownCosmeticPaint(color, paint, sizeof(paint)) == parsed);
    FormatEx(text, sizeof(text), "paint \"%s\"", color);
    AssertStrEq(text, paint, expected);
}

public void RenownTest_Cosmetics()
{
    ExpectRenownPaint("#cf6a32", true, "CF6A32");
    ExpectRenownPaint("CF6A32", true, "CF6A32");
    ExpectRenownPaint("#B8383B", true, "B8383B");
    ExpectRenownPaint("team", true, "team");
    ExpectRenownPaint("Team", true, "team");
    ExpectRenownPaint("", false, "");
    ExpectRenownPaint("#cf6a3", false, "");
    ExpectRenownPaint("#cf6a321", false, "");
    ExpectRenownPaint("#xyz123", false, "");
    ExpectRenownPaint("red", false, "");

    char hex[8];
    AssertTrue("Team Spirit on RED", ResolveRenownCosmeticPaint("team", view_as<int>(TFTeam_Red), hex, sizeof(hex)));
    AssertStrEq("Team Spirit RED colour", hex, "B8383B");
    AssertTrue("Team Spirit on BLU", ResolveRenownCosmeticPaint("team", view_as<int>(TFTeam_Blue), hex, sizeof(hex)));
    AssertStrEq("Team Spirit BLU colour", hex, "5885A2");
    AssertFalse("Team Spirit on a spectator", ResolveRenownCosmeticPaint("team", view_as<int>(TFTeam_Spectator), hex, sizeof(hex)));
    AssertTrue("a plain paint", ResolveRenownCosmeticPaint("CF6A32", view_as<int>(TFTeam_Blue), hex, sizeof(hex)));
    AssertStrEq("a plain paint ignores the team", hex, "CF6A32");
    AssertFalse("no paint", ResolveRenownCosmeticPaint("", view_as<int>(TFTeam_Red), hex, sizeof(hex)));

    GetRenownCosmeticQualityColor("strange", hex, sizeof(hex));
    AssertStrEq("Strange colour", hex, "CF6A32");
    GetRenownCosmeticQualityColor("unusual", hex, sizeof(hex));
    AssertStrEq("Unusual colour", hex, "8650AC");
    GetRenownCosmeticQualityColor("nonsense", hex, sizeof(hex));
    AssertStrEq("unknown quality is Unique", hex, "FFD700");

    char line[RENOWN_COSMETIC_CHAT_LENGTH];
    AssertTrue("title and paint", FormatRenownCosmeticChat("TF_Chat_All", "Robot Wrecker", "CF6A32", "B8383B", "Merc", "hi", line, sizeof(line)));
    AssertStrEq("title and paint line", line, "\x01\x07CF6A32[Robot Wrecker]\x01 \x07B8383BMerc\x01 :  hi");
    AssertTrue("title only", FormatRenownCosmeticChat("TF_Chat_Team", "Medic!", "FFD700", "", "Merc", "hi", line, sizeof(line)));
    AssertStrEq("title only keeps the team colour", line, "\x01(TEAM) \x07FFD700[Medic!]\x01 \x03Merc\x01 :  hi");
    AssertTrue("paint only", FormatRenownCosmeticChat("TF_Chat_AllDead", "", "", "5885A2", "Merc", "gg", line, sizeof(line)));
    AssertStrEq("paint only, dead", line, "\x01*DEAD* \x075885A2Merc\x01 :  gg");
    AssertTrue("dead team chat", FormatRenownCosmeticChat("#TF_Chat_Team_Dead", "", "", "5885A2", "Merc", "gg", line, sizeof(line)));
    AssertStrEq("dead team chat prefix", line, "\x01*DEAD*(TEAM) \x075885A2Merc\x01 :  gg");

    char injected[32];
    strcopy(injected, sizeof(injected), "BadXTitle");
    injected[3] = 7;
    AssertTrue("a title with a colour byte", FormatRenownCosmeticChat("TF_Chat_All", injected, "FFD700", "", "Merc", "hi", line, sizeof(line)));
    AssertStrEq("the colour byte is dropped", line, "\x01\x07FFD700[BadTitle]\x01 \x03Merc\x01 :  hi");

    AssertFalse("an empty look leaves the line alone", FormatRenownCosmeticChat("TF_Chat_All", "", "", "", "Merc", "hi", line, sizeof(line)));
    AssertStrEq("an empty look writes nothing", line, "");
    AssertFalse("a name change is not chat to rewrite", FormatRenownCosmeticChat("#TF_Name_Change", "Title", "FFD700", "", "Merc", "Other", line, sizeof(line)));
    AssertFalse("team chat with a location is left alone", FormatRenownCosmeticChat("TF_Chat_Team_Loc", "Title", "FFD700", "", "Merc", "hi", line, sizeof(line)));
    char longMessage[RENOWN_COSMETIC_CHAT_LENGTH];
    for (int index = 0; index < sizeof(longMessage) - 1; index++)
    {
        longMessage[index] = 'a';
    }
    longMessage[sizeof(longMessage) - 1] = '\0';
    AssertFalse("a line too long for SayText2 is left alone", FormatRenownCosmeticChat("TF_Chat_All", "Title", "FFD700", "", "Merc", longMessage, line, sizeof(line)));

    // An empty slot: no look, so chat is left alone.
    int slot = MaxClients;
    char savedPaint[RENOWN_COSMETIC_ID_LENGTH], savedTitle[RENOWN_COSMETIC_ID_LENGTH], savedText[RENOWN_COSMETIC_TITLE_LENGTH];
    strcopy(savedPaint, sizeof(savedPaint), g_RenownCosmeticPaintId[slot]);
    strcopy(savedTitle, sizeof(savedTitle), g_RenownCosmeticTitleId[slot]);
    strcopy(savedText, sizeof(savedText), g_RenownCosmeticTitleText[slot]);
    ResetRenownCosmeticsClient(slot);
    bool emptyLook = HasRenownCosmeticLook(slot);
    char title[RENOWN_COSMETIC_TITLE_LENGTH], titleHex[8], nameHex[8];
    bool emptyChat = GetRenownCosmeticChatLook(slot, title, sizeof(title), titleHex, sizeof(titleHex), nameHex, sizeof(nameHex));

    // A custom title: the merc's own words, not the catalog's name for it.
    char custom[RENOWN_COSMETIC_TITLE_LENGTH], customHex[8], afterReset[RENOWN_COSMETIC_TITLE_LENGTH];
    strcopy(g_RenownCosmeticTitleId[slot], sizeof(g_RenownCosmeticTitleId[]), "title-custom");
    strcopy(g_RenownCosmeticTitleText[slot], sizeof(g_RenownCosmeticTitleText[]), "Robot Repairman");
    bool customShown = GetRenownCosmeticTitle(slot, custom, sizeof(custom), customHex, sizeof(customHex));
    ResetRenownCosmeticsClient(slot);
    strcopy(afterReset, sizeof(afterReset), g_RenownCosmeticTitleText[slot]);

    strcopy(g_RenownCosmeticPaintId[slot], sizeof(g_RenownCosmeticPaintId[]), savedPaint);
    strcopy(g_RenownCosmeticTitleId[slot], sizeof(g_RenownCosmeticTitleId[]), savedTitle);
    strcopy(g_RenownCosmeticTitleText[slot], sizeof(g_RenownCosmeticTitleText[]), savedText);
    AssertTrue("a custom title shows", customShown);
    AssertStrEq("a custom title is the merc's own words", custom, "Robot Repairman");
    AssertStrEq("a custom title is Unique yellow", customHex, "FFD700");
    AssertStrEq("a reset slot keeps no words", afterReset, "");
    AssertFalse("a reset slot has no look", emptyLook);
    AssertFalse("a reset slot has nothing for chat", emptyChat);
    AssertStrEq("a reset slot has no title", title, "");
    AssertFalse("the world has no look", HasRenownCosmeticLook(0));
    // The title over the head (title_text_tests.inc).
    CheckRenownTitleText();
}
#endif
