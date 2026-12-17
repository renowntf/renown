#if defined _RENOWN_BARS_TESTS_INCLUDED
    #endinput
#endif
#define _RENOWN_BARS_TESTS_INCLUDED

// Self-test for bars.inc: the prices, the balance copy and the grant queue.
// Nothing here reaches the API.

#if defined RENOWN_TESTS
#include <testing>

public void RenownTest_Bars()
{
    // The prices, in bars (game-data spells.ts): 5 old shards make 1 bar.
    AssertEq("Fireball costs 8 bars", g_RenownShopCosts[FindRenownShopItem("spell-fireball")], 8);
    AssertEq("Skeleton Horde costs 17 bars", g_RenownShopCosts[FindRenownShopItem("spell-skeleton-horde")], 17);
    AssertEq("Golden finish costs 24 bars", g_RenownShopCosts[FindRenownShopItem("golden-finish")], 24);
    char text[64];
    FormatRenownBarCount(1, text, sizeof(text));
    AssertStrEq("one bar", text, "1 Australium bar");
    FormatRenownBarCount(1234, text, sizeof(text));
    AssertStrEq("bars with thousands", text, "1,234 Australium bars");
    FormatRenownBarBalance(-1, text, sizeof(text));
    AssertTrue("an unknown balance says so", StrContains(text, "not loaded") != -1);
    AssertTrue("the menu line fits", strlen(text) <= RENOWN_MENU_STATUS_CHARS);
    AssertEq("old balance is never negative", ClampRenownOldBalance(-5), 0);
    AssertEq("old balance is capped", ClampRenownOldBalance(2147483647), RENOWN_BARS_OLD_BALANCE_CAP);
    AssertTrue("the old balance is told once", ShouldRenownTellBarConversion(230, false));
    AssertFalse("not twice", ShouldRenownTellBarConversion(230, true));
    AssertFalse("not when there was none", ShouldRenownTellBarConversion(0, false));

    // The queue of a free slot: bounded, first in first out.
    int slot = 0;
    for (int client = 1; client <= MaxClients; client++)
    {
        if (!IsClientConnected(client))
        {
            slot = client;
            break;
        }
    }
    AssertTrue("a free slot for the queue test", slot > 0);
    if (slot <= 0)
    {
        return;
    }
    ResetRenownBarsClient(slot);
    AssertEq("a new merc's balance is unknown", GetRenownBars(slot), -1);
    SetRenownBars(slot, 31);
    SetRenownBars(slot, -1);
    AssertEq("a null balance keeps the last one", GetRenownBars(slot), 31);
    AssertEq("level 1 is never a grant", QueueRenownLevelBarGrants(slot, BarGrant_CareerLevel, 0, 1), 0);
    AssertEq("levels 2 to 4 are three grants", QueueRenownLevelBarGrants(slot, BarGrant_SeasonLevel, 1, 4), 3);
    AssertEq("first grant is level 2", g_RenownBarGrantLevels[slot][0], 2);
    AssertEq("a big jump fills the queue only", QueueRenownLevelBarGrants(slot, BarGrant_CareerLevel, 10, 100), RENOWN_BAR_GRANT_MAX - 3);
    AssertEq("the queue is full", CountRenownBarGrants(slot), RENOWN_BAR_GRANT_MAX);
    AssertFalse("a full queue takes no more", QueueRenownBarGrant(slot, BarGrant_ChaosCrystal, 0, "1-2-3"));
    DropRenownBarGrants(slot, 3);
    AssertEq("answered grants leave the queue", CountRenownBarGrants(slot), RENOWN_BAR_GRANT_MAX - 3);
    AssertEq("the rest move up", g_RenownBarGrantLevels[slot][0], 11);
    AssertTrue("room again", QueueRenownBarGrant(slot, BarGrant_ChaosCrystal, 0, "1-2-3"));
    AssertTrue("a crystal keeps its id", StrEqual(g_RenownBarGrantIds[slot][CountRenownBarGrants(slot) - 1], "1-2-3"));
    ResetRenownBarsClient(slot);
    AssertEq("leaving drops the queue", CountRenownBarGrants(slot), 0);
    AssertEq("and the balance", GetRenownBars(slot), -1);
}
#endif
