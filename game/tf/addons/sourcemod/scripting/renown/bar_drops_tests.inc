#if defined _RENOWN_BAR_DROPS_TESTS_INCLUDED
    #endinput
#endif
#define _RENOWN_BAR_DROPS_TESTS_INCLUDED

// Self-test for bar_drops.inc: what drops, who may take it, the pickup's id
// and its grant. Nothing here reaches the API.

#if defined RENOWN_TESTS
#include <testing>

// From RunRenownTests (tests.inc): the stored grants (bars_tests.inc) too.
void RunRenownBarGrantTests()
{
    RunRenownTestSuite("stored bar grants", RenownTest_BarGrantStore);
    RunRenownTestSuite("bar drop rolls", RenownTest_BarDropRolls);
    RunRenownTestSuite("bar drop caps", RenownTest_BarDropCaps);
    RunRenownTestSuite("bar drop grants stored", RenownTest_BarDropStore);
    RunRenownTestSuite("gold bar picked up", RenownTest_BarDropPickup);
}

public void RenownTest_BarDropRolls()
{
    AssertFalse("0 percent never drops", DoesRenownDropHit(0.0, 0.0));
    AssertTrue("a low roll drops", DoesRenownDropHit(0.4, 0.3));
    AssertFalse("a roll over the chance does not", DoesRenownDropHit(0.4, 0.5));
    AssertTrue("100 percent always drops", DoesRenownDropHit(100.0, 100.0));

    int tokens = 0, spells = 0, bundles = 0;
    for (int roll = 0; roll < 100; roll++)
    {
        switch (PickRenownLoot(roll, true, true))
        {
            case Loot_Token: tokens++;
            case Loot_Spell: spells++;
            case Loot_Bundle: bundles++;
        }
        AssertTrue("without spells and bars loot is a token", PickRenownLoot(roll, false, false) == Loot_Token);
        AssertTrue("no spell book on a Mission", PickRenownLoot(roll, false, true) != Loot_Spell);
        AssertTrue("no bars the API does not pay", PickRenownLoot(roll, true, false) != Loot_Bundle);
    }
    AssertEq("70 in 100 are tokens", tokens, 70);
    AssertEq("20 in 100 are spell books", spells, 20);
    AssertEq("10 in 100 are bundles", bundles, 10);

    // An API that does not say it pays them would refuse the grant.
    bool savedPaid = g_RenownBarDropsPaid;
    g_RenownBarDropsPaid = false;
    bool dropped = CanRenownDropBars();
    g_RenownBarDropsPaid = savedPaid;
    AssertFalse("no bars before the API says it pays them", dropped);
}

public void RenownTest_BarDropCaps()
{
    char match[16], id[RENOWN_BAR_GRANT_ID_LENGTH];
    AssertTrue("a run has a match name", GetRenownBarDropMatch("mvm_decoy-1764800000", match, sizeof(match)));
    AssertStrEq("the time of the run", match, "1764800000");
    AssertTrue("a dash in the map name is fine", GetRenownBarDropMatch("koth-example-1764800001", match, sizeof(match)));
    AssertStrEq("still the time", match, "1764800001");
    AssertFalse("none before the first run", GetRenownBarDropMatch("", match, sizeof(match)));
    AssertFalse("none for another name", GetRenownBarDropMatch("renown-test-run", match, sizeof(match)));

    // The longest id there can be still fits the API's 48 characters.
    FormatRenownFoundBarsId("1764800000", 2147483647, 65535, 2147483647, id, sizeof(id));
    AssertStrEq("the longest id", id, "1764800000-2147483647-65535-2147483647");
    AssertTrue("bars of this match", IsRenownFoundBarsOfMatch(id, "mvm_decoy-1764800000"));
    AssertFalse("bars that waited since an older match", IsRenownFoundBarsOfMatch(id, "mvm_decoy-1764800001"));
    AssertFalse("no match before the first run", IsRenownFoundBarsOfMatch(id, ""));
#if defined _ripext_included_
    JSONObject grant = new JSONObject();
    WriteRenownFoundBarsGrant(grant, BarGrant_BarBundle, 3, id);
    char kind[24], sentId[RENOWN_BAR_GRANT_ID_LENGTH], sentMatch[24];
    ReadRenownJsonString(grant, "kind", kind, sizeof(kind));
    ReadRenownJsonString(grant, "id", sentId, sizeof(sentId));
    ReadRenownJsonString(grant, "match", sentMatch, sizeof(sentMatch));
    int bars = ReadRenownJsonInt(grant, "bars", 0);
    delete grant;
    AssertStrEq("a bundle's kind", kind, "bar-bundle");
    AssertStrEq("the whole id", sentId, id);
    AssertStrEq("the match it was found in", sentMatch, "1764800000");
    AssertEq("and its bars", bars, 3);
#endif

    char savedMatch[sizeof(g_RenownBarDropMatch)];
    strcopy(savedMatch, sizeof(savedMatch), g_RenownBarDropMatch);
    FollowRenownBarDropMatch("1");
    g_RenownBarDropTaken.SetValue("example", 3);
    FollowRenownBarDropMatch("1");
    int same = GetRenownBarsTaken("example");
    FollowRenownBarDropMatch("2");
    int next = GetRenownBarsTaken("example");
    FollowRenownBarDropMatch(savedMatch);
    AssertEq("the same match keeps the count", same, 3);
    AssertEq("a new one starts at none", next, 0);

    g_RenownBarDropFullDay.SetValue("example", 20000);
    bool full = IsRenownBarDayFull("example", 20000);
    bool tomorrow = IsRenownBarDayFull("example", 20001);
    g_RenownBarDropFullDay.Remove("example");
    AssertTrue("a full day is full", full);
    AssertFalse("the next one is not", tomorrow);
    AssertFalse("nor for somebody else", IsRenownBarDayFull("example", 20000));
}

// A pickup keeps its bars and id over a leave and a restart, and two pickups
// of the same size are two rows. An example Steam ID, deleted after.
public void RenownTest_BarDropStore()
{
    int slot = FindRenownTestBarSlot();
    AssertTrue("a free slot for the bar drop store test", slot > 0);
    AssertTrue("the plugin's database", g_Database != null);
    if (slot <= 0 || g_Database == null)
    {
        return;
    }
    char example[] = "76561190000000002";
    char clean[] = "DELETE FROM bar_grants WHERE steam_id = '76561190000000002';";
    SQL_FastQuery(g_Database, clean);
    ResetRenownBarsClient(slot);
    StoreRenownBarGrant(example, BarGrant_GoldBar, 1, -1, "1-2-3-4");
    StoreRenownBarGrant(example, BarGrant_GoldBar, 1, -1, "1-2-3-5");
    StoreRenownBarGrant(example, BarGrant_GoldBar, 1, -1, "1-2-3-5");
    StoreRenownBarGrant(example, BarGrant_BarBundle, 3, -1, "1-2-3-6");
    LoadRenownBarGrants(slot, example);
    int count = CountRenownBarGrants(slot);
    bool bundle = count == 3 && g_RenownBarGrantKinds[slot][2] == BarGrant_BarBundle
        && g_RenownBarGrantLevels[slot][2] == 3 && StrEqual(g_RenownBarGrantIds[slot][2], "1-2-3-6");
    SettleRenownBarGrants(slot, 3, example);
    LoadRenownBarGrants(slot, example);
    int left = CountRenownBarGrants(slot);
    SQL_FastQuery(g_Database, clean);
    ResetRenownBarsClient(slot);
    AssertEq("each pickup is one row", count, 3);
    AssertTrue("a bundle keeps its bars and id", bundle);
    AssertEq("answered pickups are gone", left, 0);
}

int CreateRenownTestGoldBar(const float origin[3], int bars)
{
    int gold = CreateRenownFoundBars(origin, Drop_GoldBar, bars, RENOWN_BAR_DROP_LIFE);
    return gold > 0 && IsValidEntity(gold) ? gold : -1;
}

void RemoveRenownTestDrop(int entity)
{
    if (entity > 0 && FindDropRecord(entity) != -1)
    {
        RemoveDropRecord(entity);
        AcceptEntityInput(entity, "Kill");
    }
}

// A stand-in merc walks into gold bars. Every check is noted first: a failed
// one ends the suite and would leave the merc on the server.
public void RenownTest_BarDropPickup()
{
    float origin[3];
    AssertEq("no gold bar for no bars", CreateRenownFoundBars(origin, Drop_GoldBar, 0, RENOWN_BAR_DROP_LIFE), -1);
    int merc = CreateFakeClient("Renown Test Merc Gold");
    AssertTrue("a merc stand-in joined", merc > 0);
    if (merc <= 0)
    {
        return;
    }
    ChangeClientTeam(merc, RenownMercTeam());
    TF2_SetPlayerClass(merc, TFClass_Soldier);
    char savedRunId[sizeof(g_RenownMatchRunId)];
    strcopy(savedRunId, sizeof(savedRunId), g_RenownMatchRunId);
    strcopy(g_RenownMatchRunId, sizeof(g_RenownMatchRunId), "example-1764800000");
    int cap = g_CvarBarDropMatchCap.IntValue;
    int idle = g_WaveAfk[merc].idle;
    ResetRenownBarsClient(merc);

    int gold = CreateRenownTestGoldBar(origin, 1);
    bool made = gold != -1;
    char model[PLATFORM_MAX_PATH];
    if (made)
    {
        GetEntPropString(gold, Prop_Data, "m_ModelName", model, sizeof(model));
    }
    // AFK: pushed into the bar, it stays on the floor.
    g_WaveAfk[merc].idle = RENOWN_AFK_AFTER_SECONDS;
    AwardDrop(merc, gold);
    bool afkStays = made && FindDropRecord(gold) != -1 && CountRenownBarGrants(merc) == 0;
    g_WaveAfk[merc].idle = 0;
    AwardDrop(merc, gold);
    bool taken = made && FindDropRecord(gold) == -1 && CountRenownBarGrants(merc) == 1;
    bool grant = taken && g_RenownBarGrantKinds[merc][0] == BarGrant_GoldBar && g_RenownBarGrantLevels[merc][0] == 1
        && StrContains(g_RenownBarGrantIds[merc][0], "1764800000-") == 0;
    // The same entity again: its record is gone, so it pays nothing.
    AwardDrop(merc, gold);
    bool once = CountRenownBarGrants(merc) == 1;

    // At the match's cap the next bar stays for the squad.
    char finder[32];
    GetRenownBarDropFinder(merc, finder, sizeof(finder));
    g_RenownBarDropTaken.SetValue(finder, cap);
    int second = CreateRenownTestGoldBar(origin, 1);
    AwardDrop(merc, second);
    bool capStays = second != -1 && FindDropRecord(second) != -1 && CountRenownBarGrants(merc) == 1;
    RemoveRenownTestDrop(second);
    RemoveRenownTestDrop(gold);

    // Only so many lie on the floor at once.
    int others = CountRenownFoundBars();
    int bars[RENOWN_BAR_DROP_LIVE_MAX + 1];
    int live = 0;
    for (int index = 0; index < sizeof(bars); index++)
    {
        bars[index] = CreateRenownTestGoldBar(origin, 1);
        live += bars[index] != -1 ? 1 : 0;
    }
    for (int index = 0; index < sizeof(bars); index++)
    {
        RemoveRenownTestDrop(bars[index]);
    }

    g_WaveAfk[merc].idle = idle;
    g_RenownBarDropTaken.Remove(finder);
    strcopy(g_RenownMatchRunId, sizeof(g_RenownMatchRunId), savedRunId);
    ResetRenownBarsClient(merc);
    // Gone at once: later suites count the mercs on RED.
    KickClientEx(merc, "Renown test");

    AssertTrue("a gold bar was made", made);
    AssertStrEq("it wears TF2's gold ingot", model, MDL_RENOWN_GOLD_BAR);
    AssertTrue("an AFK merc leaves it", afkStays);
    AssertTrue("a merc in the fight takes it", taken);
    AssertTrue("as one grant of this match", grant);
    AssertTrue("a bar is taken once", once);
    AssertTrue("a merc at the cap leaves it", cap == 0 || capStays);
    AssertEq("the floor holds so many bars", live + others, RENOWN_BAR_DROP_LIVE_MAX);
}
#endif
