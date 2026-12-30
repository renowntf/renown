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
    int slot = FindRenownTestBarSlot();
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

int FindRenownTestBarSlot()
{
    for (int client = 1; client <= MaxClients; client++)
    {
        if (!IsClientConnected(client))
        {
            return client;
        }
    }
    return 0;
}

// More grants than the slots hold, a merc who leaves and an API that is down:
// every grant still goes out, once. An example Steam ID, deleted after.
public void RenownTest_BarGrantStore()
{
    int slot = FindRenownTestBarSlot();
    AssertTrue("a free slot for the grant store test", slot > 0);
    AssertTrue("the plugin's database", g_Database != null);
    if (slot <= 0 || g_Database == null)
    {
        return;
    }
    char example[] = "76561190000000001";
    char clean[] = "DELETE FROM bar_grants WHERE steam_id = '76561190000000001';";
    SQL_FastQuery(g_Database, clean);
    ResetRenownBarsClient(slot);
    int stored = RENOWN_BAR_GRANT_MAX + 4;
    for (int level = 2; level < 2 + stored; level++)
    {
        AssertTrue("a grant is stored", StoreRenownBarGrant(example, BarGrant_SeasonLevel, level, 3, ""));
    }
    AssertTrue("the same grant again is one row", StoreRenownBarGrant(example, BarGrant_SeasonLevel, 2, 3, ""));
    LoadRenownBarGrants(slot, example);
    AssertEq("the slots fill up", CountRenownBarGrants(slot), RENOWN_BAR_GRANT_MAX);
    AssertEq("the oldest first", g_RenownBarGrantLevels[slot][0], 2);
    AssertEq("with its season", g_RenownBarGrantSeasons[slot][0], 3);
    // They leave before an answer, and come back.
    ResetRenownBarsClient(slot);
    LoadRenownBarGrants(slot, example);
    AssertEq("nothing is lost with a leave", CountRenownBarGrants(slot), RENOWN_BAR_GRANT_MAX);
    SettleRenownBarGrants(slot, RENOWN_BAR_GRANT_MAX, example);
    AssertEq("the next ones follow", CountRenownBarGrants(slot), 4);
    AssertEq("in order", g_RenownBarGrantLevels[slot][0], 2 + RENOWN_BAR_GRANT_MAX);
    SettleRenownBarGrants(slot, 4, example);
    AssertEq("then none", CountRenownBarGrants(slot), 0);
    LoadRenownBarGrants(slot, example);
    AssertEq("and no row is left", CountRenownBarGrants(slot), 0);
    SQL_FastQuery(g_Database, clean);
    // What each answer means for the grants it was about.
    AssertTrue("no answer keeps them", ShouldRenownKeepBarGrants(0));
    AssertTrue("a busy API keeps them", ShouldRenownKeepBarGrants(503));
    AssertTrue("an old API keeps them", ShouldRenownKeepBarGrants(404));
    AssertTrue("a wrong token keeps them", ShouldRenownKeepBarGrants(401));
    AssertTrue("a workshop mission keeps them", ShouldRenownKeepBarGrants(409));
    AssertFalse("paid", ShouldRenownKeepBarGrants(200));
    AssertFalse("refused for good", ShouldRenownKeepBarGrants(400));
}
#endif
