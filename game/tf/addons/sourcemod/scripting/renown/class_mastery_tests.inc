#if defined _RENOWN_CLASS_MASTERY_TESTS_INCLUDED
    #endinput
#endif
#define _RENOWN_CLASS_MASTERY_TESTS_INCLUDED

// Self-tests for class_mastery.inc: ranks count in order, one stat check
// finishes at most one rank of a class, ranks held from before are skipped,
// and a carried building put down again is not a new building. Three made-up
// Engineer ranks sit past the loaded list; the real Engineer ranks are
// renamed while it runs. Everything it touches is put back.

#define RENOWN_MASTERY_TEST_RANKS 3

static int s_MasteryTestTargets[RENOWN_MASTERY_TEST_RANKS] = { 30, 20, 10 };

static void ResetRenownMasteryTestMerc(int client, int first)
{
    for (int index = 0; index < RENOWN_MASTERY_TEST_RANKS; index++)
    {
        int contract = first + index;
        g_ContractPeriod[client][contract] = 0;
        g_ContractProgress[client][contract] = 0;
        g_ContractCompleted[client][contract] = false;
        g_ContractShareBase[client][contract] = 0;
    }
    ResetRenownMasteryState(client);
}

// One game event worth "amount" to every Engineer rank, the way
// ApplyContractProgress counts it, on stat check "check".
static void RunRenownMasteryTestEvent(int client, int first, int check, int amount)
{
    g_RenownMasteryCheckBias = check - GetGameTickCount();
    for (int index = 0; index < RENOWN_MASTERY_TEST_RANKS; index++)
    {
        int contract = first + index;
        if (RenownMasteryRankCounts(client, contract))
        {
            int points = amount;
            CountContractPoints(client, contract, points);
        }
    }
}

public void RenownTest_ClassMasteryOrder()
{
    int client = 1;
    int first = g_ContractCount;
    if (first + RENOWN_MASTERY_TEST_RANKS > RENOWN_MAX_CONTRACTS)
    {
        AssertTrue("room for the test ranks", false);
        return;
    }

    // Hide the real Engineer ranks, so the test ranks are the ones found.
    int hidden[8];
    int hiddenCount = 0;
    for (int contract = 0; contract < first && hiddenCount < sizeof(hidden); contract++)
    {
        if (StrContains(g_ContractIds[contract], "class-mastery-engineer-") == 0)
        {
            hidden[hiddenCount++] = contract;
            g_ContractIds[contract][0] = '#';
        }
    }

    char savedIds[RENOWN_MASTERY_TEST_RANKS][RENOWN_CONTRACT_ID_LENGTH];
    char savedCadences[RENOWN_MASTERY_TEST_RANKS][16];
    int savedTargets[RENOWN_MASTERY_TEST_RANKS], savedParents[RENOWN_MASTERY_TEST_RANKS];
    int savedPeriods[RENOWN_MASTERY_TEST_RANKS], savedProgress[RENOWN_MASTERY_TEST_RANKS], savedBases[RENOWN_MASTERY_TEST_RANKS];
    bool savedCompleted[RENOWN_MASTERY_TEST_RANKS];
    for (int index = 0; index < RENOWN_MASTERY_TEST_RANKS; index++)
    {
        int contract = first + index;
        strcopy(savedIds[index], sizeof(savedIds[]), g_ContractIds[contract]);
        strcopy(savedCadences[index], sizeof(savedCadences[]), g_ContractCadence[contract]);
        savedTargets[index] = g_ContractTarget[contract];
        savedParents[index] = g_ContractParent[contract];
        savedPeriods[index] = g_ContractPeriod[client][contract];
        savedProgress[index] = g_ContractProgress[client][contract];
        savedCompleted[index] = g_ContractCompleted[client][contract];
        savedBases[index] = g_ContractShareBase[client][contract];
        FormatEx(g_ContractIds[contract], sizeof(g_ContractIds[]), "class-mastery-engineer-%d", index + 1);
        g_ContractCadence[contract][0] = '\0';
        g_ContractTarget[contract] = s_MasteryTestTargets[index];
        g_ContractParent[contract] = RENOWN_CONTRACT_NO_PARENT;
    }
    int savedHeld[10], savedDone[10];
    for (int classIndex = 0; classIndex < 10; classIndex++)
    {
        savedHeld[classIndex] = g_RenownMasteryHeld[client][classIndex];
        savedDone[classIndex] = g_RenownMasteryDoneCheck[client][classIndex];
    }
    int savedBias = g_RenownMasteryCheckBias;
    g_ContractCount = first + RENOWN_MASTERY_TEST_RANKS;
    int rank1 = first, rank2 = first + 1, rank3 = first + 2;

    // Ids read back as class and rank.
    int classIndex, rank;
    AssertTrue("a mastery id parses", GetRenownMasteryRank(rank3, classIndex, rank));
    AssertEq("its class is Engineer", classIndex, 9);
    AssertEq("its rank is III", rank, 3);

    // Check 1: one event worth a whole rank to every rank. Rank I is done;
    // Rank II does not count on the same check, though Rank I is now done.
    ResetRenownMasteryTestMerc(client, first);
    RunRenownMasteryTestEvent(client, first, 1000, 30);
    AssertTrue("tier 1 fires", g_ContractCompleted[client][rank1]);
    AssertFalse("tier 2 does not fire on the same check", g_ContractCompleted[client][rank2]);
    AssertEq("tier 2 counts nothing on the same check", g_ContractProgress[client][rank2], 0);
    AssertEq("tier 3 counts nothing", g_ContractProgress[client][rank3], 0);
    // A second event on the same check still counts nothing for Rank II.
    RunRenownMasteryTestEvent(client, first, 1000, 30);
    AssertEq("still nothing for tier 2 on that check", g_ContractProgress[client][rank2], 0);

    // Check 2: Rank II counts now, and fires on its own.
    RunRenownMasteryTestEvent(client, first, 1001, 20);
    AssertTrue("tier 2 fires on the next check", g_ContractCompleted[client][rank2]);
    AssertEq("tier 3 waits for the check after", g_ContractProgress[client][rank3], 0);

    // Check 3: Rank III counts.
    RunRenownMasteryTestEvent(client, first, 1002, 4);
    AssertEq("tier 3 counts after tier 2", g_ContractProgress[client][rank3], 4);
    AssertFalse("tier 3 not done below its goal", g_ContractCompleted[client][rank3]);

    // Rank I open: only Rank I counts, never a rank above it.
    ResetRenownMasteryTestMerc(client, first);
    RunRenownMasteryTestEvent(client, first, 2000, 10);
    AssertEq("tier 1 counts", g_ContractProgress[client][rank1], 10);
    AssertEq("tier 2 locked", g_ContractProgress[client][rank2], 0);
    AssertEq("tier 3 locked", g_ContractProgress[client][rank3], 0);
    AssertEq("Rank I is the open rank", GetRenownMasteryOpenRank(client, 9), 1);

    // Ranks I and II held from before: Rank III counts, the held ones do not.
    ResetRenownMasteryTestMerc(client, first);
    AssertTrue("a held key reads", SetRenownMasteryHeldKey(client, "engineer:1"));
    SetRenownMasteryHeldKey(client, "engineer:2");
    RunRenownMasteryTestEvent(client, first, 3000, 10);
    AssertEq("held tier 1 counts nothing", g_ContractProgress[client][rank1], 0);
    AssertEq("held tier 2 counts nothing", g_ContractProgress[client][rank2], 0);
    AssertTrue("tier 3 fires once the ones below are held", g_ContractCompleted[client][rank3]);

    // Rank III held alone (struck early): Rank I still comes first.
    ResetRenownMasteryTestMerc(client, first);
    SetRenownMasteryHeldKey(client, "engineer:3");
    RunRenownMasteryTestEvent(client, first, 4000, 30);
    AssertTrue("tier 1 fires before a rank held early", g_ContractCompleted[client][rank1]);
    AssertEq("tier 3 held early counts nothing", g_ContractProgress[client][rank3], 0);
    RunRenownMasteryTestEvent(client, first, 4001, 20);
    AssertTrue("tier 2 fires next", g_ContractCompleted[client][rank2]);
    AssertEq("all three behind the merc", GetRenownMasteryOpenRank(client, 9), 4);

    // Keys that are not a class rank are skipped.
    AssertFalse("grand is not a class rank", SetRenownMasteryHeldKey(client, "grand:1"));
    AssertFalse("no Rank VI", SetRenownMasteryHeldKey(client, "engineer:6"));
    AssertFalse("no such class", SetRenownMasteryHeldKey(client, "civilian:1"));

    // Another kind of contract is never held back.
    g_ContractIds[rank1][0] = '#';
    AssertTrue("a contract that is no rank counts", RenownMasteryRankCounts(client, rank1));

    // A building put down after it was carried is not a new building.
    AssertFalse("no entity is no redeploy", IsRenownCarryDeployed(0));
    int sentry = CreateEntityByName("obj_sentrygun");
    if (sentry > MaxClients)
    {
        AssertFalse("a new building counts", IsRenownCarryDeployed(sentry));
        SetEntProp(sentry, Prop_Send, "m_bCarryDeploy", 1);
        AssertTrue("a carried building put down again does not", IsRenownCarryDeployed(sentry));
        RemoveEntity(sentry);
    }
    else
    {
        AssertTrue("a test sentry can be made", false);
    }

    for (int index = 0; index < RENOWN_MASTERY_TEST_RANKS; index++)
    {
        int contract = first + index;
        strcopy(g_ContractIds[contract], sizeof(g_ContractIds[]), savedIds[index]);
        strcopy(g_ContractCadence[contract], sizeof(g_ContractCadence[]), savedCadences[index]);
        g_ContractTarget[contract] = savedTargets[index];
        g_ContractParent[contract] = savedParents[index];
        g_ContractPeriod[client][contract] = savedPeriods[index];
        g_ContractProgress[client][contract] = savedProgress[index];
        g_ContractCompleted[client][contract] = savedCompleted[index];
        g_ContractShareBase[client][contract] = savedBases[index];
    }
    for (int index = 0; index < hiddenCount; index++)
    {
        g_ContractIds[hidden[index]][0] = 'c';
    }
    for (int index = 0; index < 10; index++)
    {
        g_RenownMasteryHeld[client][index] = savedHeld[index];
        g_RenownMasteryDoneCheck[client][index] = savedDone[index];
    }
    g_RenownMasteryCheckBias = savedBias;
    g_ContractCount = first;
}
