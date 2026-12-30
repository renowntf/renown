#if defined _RENOWN_TITLE_TEXT_TESTS_INCLUDED
    #endinput
#endif
#define _RENOWN_TITLE_TEXT_TESTS_INCLUDED

// Titles over the head: unit tests (RENOWN_TESTS builds only). Run by
// RenownTest_Cosmetics (cosmetics_tests.inc).
// Included from cosmetics.inc.

#if defined RENOWN_TESTS
#include <testing>

void CheckRenownTitleText()
{
    CheckRenownTitleTextRules();
    CheckRenownTitleTextWords();
    CheckRenownTitleTextEntity();
}

void CheckRenownTitleTextRules()
{
    int color[3];
    ReadRenownTitleTextColor("CF6A32", color);
    AssertTrue("title text: Strange orange", color[0] == 0xCF && color[1] == 0x6A && color[2] == 0x32);
    ReadRenownTitleTextColor("nonsense", color);
    AssertTrue("title text: no colour is gold", color[0] == 0xFF && color[1] == 0xD7 && color[2] == 0x00);

    AssertTrue("title text: another player sees it", SeesRenownTitleText(1, 2, 0, 500.0, 2500.0));
    AssertFalse("title text: the wearer does not", SeesRenownTitleText(1, 1, 0, 500.0, 2500.0));
    AssertFalse("title text: nor who looks through their eyes", SeesRenownTitleText(1, 2, 1, 500.0, 2500.0));
    AssertTrue("title text: who looks through other eyes does", SeesRenownTitleText(1, 2, 3, 500.0, 2500.0));
    AssertFalse("title text: too far", SeesRenownTitleText(1, 2, 0, 2501.0, 2500.0));
    AssertFalse("title text: too near", SeesRenownTitleText(1, 2, 0, 10.0, 2500.0));

    int red = view_as<int>(TFTeam_Red);
    AssertTrue("title text: a merc in play", MayShowRenownTitleText(true, red, false));
    AssertFalse("title text: not when dead", MayShowRenownTitleText(false, red, false));
    AssertFalse("title text: not when cloaked or disguised", MayShowRenownTitleText(true, red, true));
    AssertFalse("title text: not on a spectator", MayShowRenownTitleText(true, view_as<int>(TFTeam_Spectator), false));
}

// The title from the catalog, and another feature's words before it.
void CheckRenownTitleTextWords()
{
    int slot = MaxClients;
    char savedTitle[RENOWN_COSMETIC_ID_LENGTH], savedSet[RENOWN_COSMETIC_TITLE_LENGTH], savedHex[8];
    strcopy(savedTitle, sizeof(savedTitle), g_RenownCosmeticTitleId[slot]);
    strcopy(savedSet, sizeof(savedSet), g_TitleTextSet[slot]);
    strcopy(savedHex, sizeof(savedHex), g_TitleTextSetHex[slot]);
    g_TitleTextSet[slot][0] = '\0';
    g_RenownCosmeticTitleId[slot][0] = '\0';

    char text[RENOWN_COSMETIC_TITLE_LENGTH], hex[8];
    bool none = GetRenownOverheadText(slot, text, sizeof(text), hex, sizeof(hex));

    g_RenownCosmeticTitles.SetString("title-test-only", "FFD700Hired Gun");
    strcopy(g_RenownCosmeticTitleId[slot], sizeof(g_RenownCosmeticTitleId[]), "title-test-only");
    char worn[RENOWN_COSMETIC_TITLE_LENGTH], wornHex[8];
    bool title = GetRenownOverheadText(slot, worn, sizeof(worn), wornHex, sizeof(wornHex));

    strcopy(g_TitleTextSet[slot], sizeof(g_TitleTextSet[]), "Merc of the Day");
    strcopy(g_TitleTextSetHex[slot], sizeof(g_TitleTextSetHex[]), "38F3AB");
    bool words = GetRenownOverheadText(slot, text, sizeof(text), hex, sizeof(hex));

    g_RenownCosmeticTitles.Remove("title-test-only");
    strcopy(g_RenownCosmeticTitleId[slot], sizeof(g_RenownCosmeticTitleId[]), savedTitle);
    strcopy(g_TitleTextSet[slot], sizeof(g_TitleTextSet[]), savedSet);
    strcopy(g_TitleTextSetHex[slot], sizeof(g_TitleTextSetHex[]), savedHex);

    AssertFalse("title text: no title, no text", none);
    AssertTrue("title text: a worn title", title);
    AssertStrEq("title text: its name", worn, "Hired Gun");
    AssertStrEq("title text: its colour", wornHex, "FFD700");
    AssertTrue("title text: another feature's words", words);
    AssertStrEq("title text: come before the title", text, "Merc of the Day");
    AssertStrEq("title text: in their own colour", hex, "38F3AB");
}

// On any player in the server, a bot too. The timer keeps off bots, so the
// text is made and removed by hand.
void CheckRenownTitleTextEntity()
{
    int client = 0;
    for (int slot = 1; slot <= MaxClients && client == 0; slot++)
    {
        client = IsClientInGame(slot) && !IsClientSourceTV(slot) && GetRenownTitleTextEntity(slot) == -1 ? slot : 0;
    }
    if (client == 0)
    {
        return;
    }
    int savedReserve = g_CvarRobotLabelsReserve.IntValue;
    int before = CountRenownTitleTexts();
    g_TitleTextRetryAt = 0.0;
    g_CvarRobotLabelsReserve.IntValue = 2048;
    AssertEq("title text: none when the reserve is not free", MakeRenownTitleText(client), -1);
    g_CvarRobotLabelsReserve.IntValue = 0;
    AssertEq("title text: the next try waits", MakeRenownTitleText(client), -1);
    g_TitleTextRetryAt = 0.0;

    int entity = MakeRenownTitleText(client);
    AssertTrue("title text: one is made", entity != -1);
    if (entity != -1)
    {
        char text[RENOWN_COSMETIC_TITLE_LENGTH];
        GetEntityClassname(entity, text, sizeof(text));
        AssertStrEq("title text: TF2's own text entity", text, RENOWN_WORLD_TEXT_CLASS);
        DressRenownTitleText(client, entity, "Hired Gun", "FFD700");
        GetEntPropString(entity, Prop_Send, "m_szText", text, sizeof(text));
        AssertStrEq("title text: TF2 has the title", text, "Hired Gun");
        AssertEq("title text: it hangs on its merc", GetEntPropEnt(entity, Prop_Data, "m_pParent"), client);
        AssertEq("title text: counted", CountRenownTitleTexts(), before + 1);
        AssertTrue("title text: the wearer is not sent it", OnRenownTitleTextTransmit(entity, client) == Plugin_Handled);
    }
    RemoveRenownTitleText(client);
    AssertEq("title text: none left behind", CountRenownTitleTexts(), before);

    SetRenownOverheadText(client, "Merc of the Day");
    AssertStrEq("title text: words from another feature are kept", g_TitleTextSet[client], "Merc of the Day");
    ResetRenownTitleTextClient(client);
    AssertStrEq("title text: and go when the merc leaves", g_TitleTextSet[client], "");
    g_CvarRobotLabelsReserve.IntValue = savedReserve;
    g_TitleTextRetryAt = 0.0;
}
#endif
