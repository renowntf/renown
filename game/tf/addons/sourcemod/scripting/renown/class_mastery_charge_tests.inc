#if defined _RENOWN_CLASS_MASTERY_CHARGE_TESTS_INCLUDED
    #endinput
#endif
#define _RENOWN_CLASS_MASTERY_CHARGE_TESTS_INCLUDED

// Self-tests for class_mastery_charge.inc, run by RenownTest_ClassMasteryOrder:
// the tiers are tracks 10 to 12, their ranks are held and go in order like a
// class's, and the "charge" filter counts its own tier only. One made-up
// contract sits past the loaded list; everything touched is put back.

void RunRenownChargeMasteryTests(int client)
{
    AssertEq("Overcharged is track 10", FindRenownMasteryClass("overcharged"), 10);
    AssertEq("Australium is track 11", FindRenownMasteryClass("megacharged"), 11);
    AssertEq("Cursed is track 12", FindRenownMasteryClass("chaos"), 12);
    AssertEq("a stock robot has no track", FindRenownMasteryClass("stock"), 0);
    AssertEq("a class keeps its index", FindRenownMasteryClass("engineer"), 9);
    AssertEq("the last tier is the last track", RENOWN_MASTERY_CHARGE_BASE + view_as<int>(Tier_Count), RENOWN_MASTERY_TRACKS);
    char id[16];
    GetRenownMasteryTrackId(12, id, sizeof(id));
    AssertStrEq("track 12 reads back", id, "chaos");
    GetRenownMasteryTrackId(7, id, sizeof(id));
    AssertStrEq("track 7 is a class", id, "pyro");

    AssertTrue("an Overcharged robot counts", MatchesRenownChargeFilter(Tier_Overcharged, "overcharged"));
    AssertFalse("not for another tier", MatchesRenownChargeFilter(Tier_Overcharged, "megacharged"));
    AssertFalse("a stock robot counts for no tier", MatchesRenownChargeFilter(Tier_Civilian, "overcharged"));
    AssertFalse("an event without a tier never does", MatchesRenownChargeFilter(Tier_Count, "chaos"));
    AssertFalse("an empty filter is not any", MatchesRenownChargeFilter(Tier_Chaos, ""));

    int contract = g_ContractCount;
    if (contract >= RENOWN_MAX_CONTRACTS)
    {
        AssertTrue("room for the test contract", false);
        return;
    }
    int savedHeld[RENOWN_MASTERY_TRACKS];
    for (int track = 0; track < RENOWN_MASTERY_TRACKS; track++)
    {
        savedHeld[track] = g_RenownMasteryHeld[client][track];
    }
    int savedCheck = g_RenownMasteryDoneCheck[client][12];
    char savedId[RENOWN_CONTRACT_ID_LENGTH];
    strcopy(savedId, sizeof(savedId), g_ContractIds[contract]);
    g_ContractCount = contract + 1;

    strcopy(g_ContractIds[contract], sizeof(g_ContractIds[]), "class-mastery-chaos-3");
    int track, rank;
    AssertTrue("a tier rank parses", GetRenownMasteryRank(contract, track, rank));
    AssertEq("its track is Cursed", track, 12);
    AssertEq("its rank is III", rank, 3);

    for (int index = 0; index < RENOWN_MASTERY_TRACKS; index++)
    {
        g_RenownMasteryHeld[client][index] = 0;
    }
    g_RenownMasteryDoneCheck[client][12] = -1;
    AssertTrue("a held tier key reads", SetRenownMasteryHeldKey(client, "chaos:1"));
    AssertFalse("no Rank VI of a tier", SetRenownMasteryHeldKey(client, "chaos:6"));
    AssertFalse("stock is no track", SetRenownMasteryHeldKey(client, "stock:1"));
    AssertTrue("Rank I of Cursed is held", IsRenownMasteryRankHeld(client, 12, 1));
    AssertFalse("Rank I of Overcharged is not", IsRenownMasteryRankHeld(client, 10, 1));
    AssertFalse("nor any class rank", IsRenownMasteryRankHeld(client, 9, 1));
    SetRenownMasteryHeldKey(client, "chaos:2");
    AssertTrue("Rank III counts once I and II are held", RenownMasteryRankCounts(client, contract));
    NoteRenownMasteryRankDone(client, contract);
    AssertFalse("one rank of a tier per stat check", RenownMasteryRankCounts(client, contract));

    strcopy(g_ContractIds[contract], sizeof(g_ContractIds[]), savedId);
    g_ContractCount = contract;
    g_RenownMasteryDoneCheck[client][12] = savedCheck;
    for (int index = 0; index < RENOWN_MASTERY_TRACKS; index++)
    {
        g_RenownMasteryHeld[client][index] = savedHeld[index];
    }

    // Rank V of a tier, as the merc reads it: a title and no nameplate.
    g_RenownChatEchoSlot = client;
    SayRenownMasteryRank(client, "Cursed mastery V", "Cursed Master", 5, false, 2000, true, true);
    g_RenownChatEchoSlot = 0;
}
