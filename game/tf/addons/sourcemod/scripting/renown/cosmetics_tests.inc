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

// A two-colour paint, Smissmas Spirit: RED, then green (#674).
void CheckRenownTwoColourPaint()
{
    AssertEq("an even name is cut in the middle", RenownNameHalf("Merc"), 2);
    AssertEq("the odd character is on the left", RenownNameHalf("Medic"), 3);
    AssertEq("one character has no second half", RenownNameHalf("M"), 1);
    AssertEq("an empty name", RenownNameHalf(""), 0);
    // Two bytes (C3 A9), three (E2 82 AC) and four (F0 9F A4 96) each stay whole.
    AssertEq("two-byte characters stay whole", RenownNameHalf("\xC3\xA9\xC3\xA9\xC3\xA9"), 4);
    AssertEq("a three-byte character stays whole", RenownNameHalf("a\xE2\x82\xAC!"), 4);
    AssertEq("a four-byte character stays whole", RenownNameHalf("\xF0\x9F\xA4\x96\xF0\x9F\xA4\x96"), 4);
    AssertEq("one long character has no second half", RenownNameHalf("\xF0\x9F\xA4\x96"), 4);
    AssertEq("broken bytes have no second half", RenownNameHalf("\xA9\xA9"), 2);

    char line[RENOWN_COSMETIC_CHAT_LENGTH], plain[RENOWN_COSMETIC_CHAT_LENGTH];
    AssertTrue("a two-colour name", FormatRenownCosmeticChat("TF_Chat_All", "", "", "B8383B", "Merc", "hi", line, sizeof(line), "4C6B22"));
    AssertStrEq("half RED, half green", line, "\x01\x07B8383BMe\x074C6B22rc\x01 :  hi");
    AssertTrue("a two-colour name with a title", FormatRenownCosmeticChat("TF_Chat_Team", "Robot Wrecker", "CF6A32", "B8383B", "Medic", "hi", line, sizeof(line), "4C6B22"));
    AssertStrEq("the title keeps its colour", line, "\x01(TEAM) \x07CF6A32[Robot Wrecker]\x01 \x07B8383BMed\x074C6B22ic\x01 :  hi");
    AssertTrue("a name of one character", FormatRenownCosmeticChat("TF_Chat_All", "", "", "B8383B", "M", "hi", line, sizeof(line), "4C6B22"));
    AssertStrEq("it has the first colour only", line, "\x01\x07B8383BM\x01 :  hi");
    AssertTrue("a second colour with no paint", FormatRenownCosmeticChat("TF_Chat_All", "Medic!", "FFD700", "", "Merc", "hi", line, sizeof(line), "4C6B22"));
    AssertStrEq("the name keeps the team colour", line, "\x01\x07FFD700[Medic!]\x01 \x03Merc\x01 :  hi");

    // One byte too long with the second colour: the line keeps its first.
    char message[RENOWN_COSMETIC_CHAT_LENGTH];
    for (int index = 0; index < 216; index++)
    {
        message[index] = 'a';
    }
    message[216] = '\0';
    AssertTrue("a line with room for one colour", FormatRenownCosmeticChat("TF_Chat_All", "", "", "B8383B", "Merc", message, line, sizeof(line), "4C6B22"));
    FormatRenownCosmeticChat("TF_Chat_All", "", "", "B8383B", "Merc", message, plain, sizeof(plain));
    AssertStrEq("it is drawn in one colour", line, plain);
    message[215] = '\0';
    AssertTrue("a line that just has room for both", FormatRenownCosmeticChat("TF_Chat_All", "", "", "B8383B", "Merc", message, line, sizeof(line), "4C6B22"));
    AssertTrue("it is drawn in both", StrContains(line, "\x074C6B22") != -1);

    // What a merc wears, by paint id. The map and the slot are put back.
    int slot = MaxClients;
    char saved[RENOWN_COSMETIC_ID_LENGTH], worn[8], other[8];
    strcopy(saved, sizeof(saved), g_RenownCosmeticPaintId[slot]);
    g_RenownCosmeticPaints2.SetString("test-paint-two", "4C6B22");
    strcopy(g_RenownCosmeticPaintId[slot], sizeof(g_RenownCosmeticPaintId[]), "test-paint-two");
    GetRenownCosmeticNameHex2(slot, worn, sizeof(worn));
    strcopy(g_RenownCosmeticPaintId[slot], sizeof(g_RenownCosmeticPaintId[]), "test-paint-one");
    GetRenownCosmeticNameHex2(slot, other, sizeof(other));
    g_RenownCosmeticPaints2.Remove("test-paint-two");
    strcopy(g_RenownCosmeticPaintId[slot], sizeof(g_RenownCosmeticPaintId[]), saved);
    AssertStrEq("a two-colour paint has its second colour", worn, "4C6B22");
    AssertStrEq("any other paint has none", other, "");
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
    CheckRenownTwoColourPaint();
    // The title over the head (title_text_tests.inc).
    CheckRenownTitleText();
}
#endif
