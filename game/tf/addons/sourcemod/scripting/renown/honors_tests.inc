#if defined _RENOWN_HONORS_TESTS_INCLUDED
    #endinput
#endif
#define _RENOWN_HONORS_TESTS_INCLUDED

// Daily honours: unit tests (RENOWN_TESTS builds only, run from tests.inc).
// Included from cosmetics.inc.

#if defined RENOWN_TESTS
#include <testing>

public void RenownTest_Honors()
{
    // An empty slot, so no merc's own honour is touched.
    int slot = MaxClients;
    int savedMax = g_CvarRenownHonorBoostMax.IntValue;
    char savedPaint[RENOWN_COSMETIC_ID_LENGTH], savedTitle[RENOWN_COSMETIC_ID_LENGTH];
    strcopy(savedPaint, sizeof(savedPaint), g_RenownCosmeticPaintId[slot]);
    strcopy(savedTitle, sizeof(savedTitle), g_RenownCosmeticTitleId[slot]);
    g_RenownCosmeticPaintId[slot][0] = '\0';
    g_RenownCosmeticTitleId[slot][0] = '\0';
    g_CvarRenownHonorBoostMax.IntValue = 50;

    ResetRenownHonorClient(slot);
    int none = GetRenownHonorBonus(slot, 100);
    bool lookBefore = HasRenownCosmeticLook(slot);

    SetRenownHonor(slot, 5, "Guardian Angel");
    int hundred = GetRenownHonorBonus(slot, 100);
    // Five pickups of 5 credits: 1.25 XP owed, paid as it adds up.
    int small = 0;
    for (int pickup = 0; pickup < 5; pickup++)
    {
        small += GetRenownHonorBonus(slot, 5);
    }
    int noCredits = GetRenownHonorBonus(slot, 0);
    int world = GetRenownHonorBonus(0, 100);
    int notice = TakeRenownHonorNotice(slot);
    int noticeAgain = TakeRenownHonorNotice(slot);

    char title[RENOWN_COSMETIC_TITLE_LENGTH], titleHex[8], nameHex[8];
    bool lookHeld = HasRenownCosmeticLook(slot);
    bool chatHeld = GetRenownCosmeticChatLook(slot, title, sizeof(title), titleHex, sizeof(titleHex), nameHex, sizeof(nameHex));

    g_CvarRenownHonorBoostMax.IntValue = 3;
    int limited = GetRenownHonorPercent(slot);
    g_CvarRenownHonorBoostMax.IntValue = 0;
    int off = GetRenownHonorBonus(slot, 100);
    g_CvarRenownHonorBoostMax.IntValue = 50;

    // The API has been silent for longer than an answer is believed.
    g_RenownHonorUntil[slot] = GetTime() - 1;
    int stale = GetRenownHonorBonus(slot, 100);
    char staleTitle[RENOWN_HONOR_TITLE_LENGTH];
    bool staleHeld = GetRenownHonorTitle(slot, staleTitle, sizeof(staleTitle));

    ResetRenownHonorClient(slot);
    g_CvarRenownHonorBoostMax.IntValue = savedMax;
    strcopy(g_RenownCosmeticPaintId[slot], sizeof(g_RenownCosmeticPaintId[]), savedPaint);
    strcopy(g_RenownCosmeticTitleId[slot], sizeof(g_RenownCosmeticTitleId[]), savedTitle);

    AssertEq("no honour, no bonus", none, 0);
    AssertFalse("no honour, no look", lookBefore);
    AssertEq("5% of 100 credits is 5 XP", hundred, 5);
    AssertEq("small pickups add up: 25 credits add 1 XP so far", small, 1);
    AssertEq("no credits, no bonus", noCredits, 0);
    AssertEq("the world has no bonus", world, 0);
    AssertEq("the notice shows all of it", notice, 6);
    AssertEq("the notice shows it once", noticeAgain, 0);
    AssertTrue("a holder has a look", lookHeld);
    AssertTrue("a holder has a title in chat", chatHeld);
    AssertStrEq("the chat title is the honour", title, "Guardian Angel");
    AssertStrEq("the chat title is honour green", titleHex, RENOWN_HONOR_COLOR);
    AssertEq("the server limit holds", limited, 3);
    AssertEq("a limit of 0 turns the bonus off", off, 0);
    AssertEq("no bonus when the API is silent", stale, 0);
    AssertFalse("no title when the API is silent", staleHeld);
}
#endif
